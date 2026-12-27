import { Response } from 'express'
import sql from '../db'
import { AuthRequest } from '../middleware/authMiddleware'

export async function getWeeklyActivity(req: AuthRequest, res: Response) {
    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי לצפות בפעילות' })

    let failureStage = 'user-lookup'
    try {
        let targetUserId = req.user.user_id
        let targetUserRole = req.user.role
        if (req.query.user_id !== undefined) {
            if (req.user.role !== 'admin') return res.status(403).json({ error: 'אין הרשאה לצפות בפעילות של משתמש אחר' })
            if (typeof req.query.user_id !== 'string' || !/^[1-9]\d*$/.test(req.query.user_id)) {
                return res.status(400).json({ error: 'מזהה משתמש לא תקין' })
            }
            targetUserId = Number(req.query.user_id)
            if (!Number.isSafeInteger(targetUserId)) return res.status(400).json({ error: 'מזהה משתמש לא תקין' })
        }

        if (req.user.role === 'admin') {
            const target = await sql`SELECT user_id, role FROM users WHERE user_id = ${targetUserId}`
            if (!target.length) return res.status(404).json({ error: 'המשתמש לא נמצא' })
            targetUserRole = target[0].role
        }

        failureStage = 'weekly-summary'
        const activity = await sql`
            WITH bounds AS (
                SELECT
                    ((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                        ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) - 49)::date AS first_week,
                    ((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                        ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7))::date AS current_week,
                    ((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                        ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) + 7)::date AS next_week
            ),
            weeks AS (
                SELECT generate_series(first_week::timestamp, current_week::timestamp, interval '1 week')::date AS week_start
                FROM bounds
            ),
            lesson_plans_by_user AS (
                SELECT COALESCE(plan_id, id) AS plan_id, MIN(uploaded_at) AS created_at
                FROM lesson_plans
                WHERE uploaded_by = ${targetUserId}
                GROUP BY COALESCE(plan_id, id)
            ),
            activity AS (
                SELECT m.date AS activity_date, 'meetings'::text AS metric, m.id::text AS event_id
                FROM meetings m
                JOIN teachers t ON t.user_id = ${targetUserId} AND t.name <> ''
                CROSS JOIN bounds b
                WHERE m.date >= b.first_week AND m.date < b.next_week
                    AND position(t.name IN m.participants::text) > 0
                UNION ALL
                SELECT (l.created_at AT TIME ZONE 'Asia/Jerusalem')::date, 'forms'::text, l.id::text
                FROM form_links l
                CROSS JOIN bounds b
                WHERE l.created_by = ${targetUserId}
                    AND (l.created_at AT TIME ZONE 'Asia/Jerusalem')::date >= b.first_week
                    AND (l.created_at AT TIME ZONE 'Asia/Jerusalem')::date < b.next_week
                UNION ALL
                SELECT (p.created_at AT TIME ZONE 'Asia/Jerusalem')::date, 'lesson_plans'::text, p.plan_id::text
                FROM lesson_plans_by_user p
                CROSS JOIN bounds b
                WHERE (p.created_at AT TIME ZONE 'Asia/Jerusalem')::date >= b.first_week
                    AND (p.created_at AT TIME ZONE 'Asia/Jerusalem')::date < b.next_week
                UNION ALL
                SELECT (p.occurred_at AT TIME ZONE 'Asia/Jerusalem')::date, 'pupil_updates'::text, p.id::text
                FROM pupil_update_activity p
                CROSS JOIN bounds b
                WHERE p.user_id = ${targetUserId}
                    AND (p.occurred_at AT TIME ZONE 'Asia/Jerusalem')::date >= b.first_week
                    AND (p.occurred_at AT TIME ZONE 'Asia/Jerusalem')::date < b.next_week
            ),
            metrics AS (
                SELECT * FROM (VALUES
                    ('meetings'::text),
                    ('forms'::text),
                    ('lesson_plans'::text),
                    ('pupil_updates'::text)
                ) AS items(metric)
            )
            SELECT to_char(w.week_start, 'YYYY-MM-DD') AS week_start, m.metric, COUNT(a.event_id)::int AS count
            FROM weeks w
            CROSS JOIN metrics m
            LEFT JOIN activity a
                ON a.metric = m.metric
                AND a.activity_date >= w.week_start
                AND a.activity_date < w.week_start + 7
            GROUP BY w.week_start, m.metric
            ORDER BY w.week_start, m.metric
        `

        let formsSent: unknown[] = []
        let pupilChanges: unknown[] = []
        let meetings: unknown[] = []
        let lessonPlans: unknown[] = []
        failureStage = 'meetings-list'
        meetings = await sql`
            SELECT m.id, m.date, m.subject, m.participants, m.summary, m.recommendation,
                m.pupil_id, p.name AS pupil_name, p.class_name,
                to_char(
                    m.date - ((extract(dow from m.date)::integer - 6 + 7) % 7),
                    'YYYY-MM-DD'
                ) AS week_start
            FROM meetings m
            JOIN pupils_view p ON p.id = m.pupil_id
            JOIN teachers t ON t.user_id = ${targetUserId} AND t.name <> ''
            WHERE m.date >=
                (((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                    ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) - 49))::date
                AND m.date <
                (((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                    ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) + 7))::date
                AND position(t.name IN m.participants::text) > 0
            ORDER BY m.date DESC
        `
        failureStage = 'lesson-plans-list'
        if (targetUserRole === 'admin') {
            lessonPlans = await sql`
                SELECT COALESCE(l.plan_id, l.id) AS id, l.subject, l.class_name,
                    MIN(l.uploaded_at) AS uploaded_at,
                    to_char(
                        ((MIN(l.uploaded_at) AT TIME ZONE 'Asia/Jerusalem')::date -
                            ((extract(dow from (MIN(l.uploaded_at) AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7)),
                        'YYYY-MM-DD'
                    ) AS week_start,
                    json_agg(json_build_object(
                        'file_url', l.file_url,
                        'file_name', l.file_name,
                        'file_type', l.file_type
                    )) AS files
                FROM lesson_plans l
                WHERE l.uploaded_by = ${targetUserId}
                    AND (l.uploaded_at AT TIME ZONE 'Asia/Jerusalem')::date >=
                        (((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                            ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) - 49))::date
                    AND (l.uploaded_at AT TIME ZONE 'Asia/Jerusalem')::date <
                        (((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                            ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) + 7))::date
                GROUP BY COALESCE(l.plan_id, l.id), l.subject, l.class_name
                ORDER BY uploaded_at DESC
            `
        }
        failureStage = 'forms-list'
        formsSent = await sql`
                    SELECT l.id, l.pupil_id, l.created_at, l.form_type, l.pupil_name, l.class_name,
                        (l.consent_form_id IS NOT NULL) AS second_signature,
                        to_char(
                            ((l.created_at AT TIME ZONE 'Asia/Jerusalem')::date -
                                ((extract(dow from (l.created_at AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7)),
                            'YYYY-MM-DD'
                        ) AS week_start,
                        CASE WHEN l.used_at IS NOT NULL THEN 'used'
                            WHEN l.revoked_at IS NOT NULL THEN 'revoked'
                            WHEN l.expires_at <= now() THEN 'expired'
                            WHEN l.consent_form_id IS NOT NULL AND COALESCE(c.data->>l.signature_field, '') <> '' THEN 'superseded'
                            ELSE 'pending' END AS status
                    FROM form_links l
                    LEFT JOIN consent_forms c ON c.id = l.consent_form_id
                    WHERE l.created_by = ${targetUserId}
                        AND (l.created_at AT TIME ZONE 'Asia/Jerusalem')::date >=
                            (((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                                ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) - 49))::date
                        AND (l.created_at AT TIME ZONE 'Asia/Jerusalem')::date <
                            (((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                                ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) + 7))::date
                    ORDER BY l.created_at DESC
                    LIMIT 100
                `
        failureStage = 'pupil-changes'
        pupilChanges = await sql`
                    SELECT a.id, a.pupil_id, a.occurred_at, a.action, a.changed_fields, p.name AS pupil_name, p.class_name,
                        to_char(
                            ((a.occurred_at AT TIME ZONE 'Asia/Jerusalem')::date -
                                ((extract(dow from (a.occurred_at AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7)),
                            'YYYY-MM-DD'
                        ) AS week_start
                    FROM pupil_update_activity a
                    JOIN pupils_view p ON p.id = a.pupil_id
                    WHERE a.user_id = ${targetUserId}
                        AND (a.occurred_at AT TIME ZONE 'Asia/Jerusalem')::date >=
                            (((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                                ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) - 49))::date
                        AND (a.occurred_at AT TIME ZONE 'Asia/Jerusalem')::date <
                            (((now() AT TIME ZONE 'Asia/Jerusalem')::date -
                                ((extract(dow from (now() AT TIME ZONE 'Asia/Jerusalem'))::integer - 6 + 7) % 7) + 7))::date
                    ORDER BY a.occurred_at DESC
                    LIMIT 100
                `

        const visibleActivity = targetUserRole === 'admin'
            ? activity
            : activity.filter(item => item.metric !== 'lesson_plans')
        res.setHeader('Cache-Control', 'no-store')
        return res.json({
            weeks: visibleActivity,
            forms_sent: formsSent,
            pupil_changes: pupilChanges,
            meetings,
            lesson_plans: lessonPlans
        })
    } catch (error) {
        console.error(`Failed to fetch weekly user activity (${failureStage})`, error)
        const errorCode = typeof error === 'object' && error !== null && 'code' in error &&
            typeof error.code === 'string' ? error.code : undefined
        return res.status(500).json({
            error: 'שגיאה בטעינת הפעילות השבועית',
            error_stage: failureStage,
            ...(errorCode ? { error_code: errorCode } : {})
        })
    }
}

export async function listDashboardUsers(req: AuthRequest, res: Response) {
    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי לצפות בפעילות' })
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'אין הרשאה לצפות ברשימת המשתמשים' })

    try {
        const users = await sql`SELECT user_id, user_name, role FROM users ORDER BY user_name`
        res.setHeader('Cache-Control', 'no-store')
        return res.json(users)
    } catch (error) {
        console.error('Failed to fetch dashboard users', error)
        return res.status(500).json({ error: 'שגיאה בטעינת המשתמשים' })
    }
}
