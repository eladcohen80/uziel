import { useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar'
import PupilsTable from '../components/PupilsTable'
import PupilsFilterProvider from '../components/PupilsFilterProvider'

export default function PupilsPage() {
  const navigate = useNavigate()

  return (
    <div className="page pupils-page">
      {/* פקדי הסינון של הטבלה מוצגים בנאבאר, לכן שניהם עטופים באותו provider */}
      <PupilsFilterProvider>
        <Navbar />
        <button type="button" className="page-add-button" onClick={() => navigate('/pupilForm')}>
          הוספת תלמיד
        </button>
        <PupilsTable />
      </PupilsFilterProvider>
    </div>
  )
}
