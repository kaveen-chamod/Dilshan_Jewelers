import BackendStatus from '../components/BackendStatus.jsx'

function SystemStatusPage() {
  return (
    <div className="page-stack page-stack--narrow">
      <div className="page-heading">
        <p className="eyebrow">WORKSPACE SETTINGS</p>
        <h1>System status</h1>
        <p>
          Check whether this workspace can reach its backend service.
        </p>
      </div>

      <BackendStatus />

    </div>
  )
}

export default SystemStatusPage
