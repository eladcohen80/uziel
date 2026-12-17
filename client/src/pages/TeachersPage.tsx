import { useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar'
import TeachersTable from '../components/TeachersTable'
import { getStoredUser } from '../services/authService'

export default function TeachersPage() {
  const navigate = useNavigate()
  const isAdmin = getStoredUser()?.role === 'admin'

  return (
    <div className="page teachers-page">
      <Navbar />
      {isAdmin && (
        <button type="button" className="page-add-button" onClick={() => navigate('/teacherForm')}>
          הוספת איש צוות
        </button>
      )}
      <TeachersTable />
    </div>
  )
}
