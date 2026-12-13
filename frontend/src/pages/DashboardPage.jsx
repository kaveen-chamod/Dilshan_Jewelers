import { ArrowUpRight, Boxes, Code2, Settings2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/authState.js'
import BackendStatus from '../components/BackendStatus.jsx'

const foundations = [
  {
    Icon: Code2,
    title: 'Modern interface',
    detail: 'A responsive React workspace, ready to grow with your team.',
  },
  {
    Icon: Boxes,
    title: 'Connected services',
    detail: 'Frontend and backend are organized as separate applications.',
  },
  {
    Icon: Settings2,
    title: 'Environment-aware',
    detail: 'Service URLs can be configured without changing application code.',
  },
]

function DashboardPage() {
  const { user } = useAuth()
  const roleLabel = user.role === 'admin' ? 'Administrator' : 'Collector'

  return (
    <div className="page-stack">
      <section className="welcome-panel">
        <div className="welcome-panel__copy">
          <p className="eyebrow eyebrow--light">{roleLabel.toUpperCase()} WORKSPACE</p>
          <h1>Welcome, {user.name}</h1>
          <p>
            You are signed in to the Dilshan Jewelers management workspace.
            Your role-based workspace is ready.
          </p>
          <Link className="text-link" to="/system-status">
            View system status <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="welcome-panel__ornament" aria-hidden="true">
          <div className="ornament-ring ornament-ring--outer" />
          <div className="ornament-ring ornament-ring--inner" />
          <span className="ornament-gem">D</span>
        </div>
      </section>

      <section className="overview-grid" aria-label="Workspace overview">
        <BackendStatus />

        <div className="foundation-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">THE FOUNDATION</p>
              <h2>Built for your workflow</h2>
            </div>
            <span className="section-heading__badge">READY TO GROW</span>
          </div>
          <div className="foundation-list">
            {foundations.map(({ Icon, title, detail }) => (
              <div className="foundation-item" key={title}>
                <span className="foundation-item__icon">
                  <Icon size={17} />
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="page-footer">
        <span>Dilshan Jewelers Management System</span>
        <span>Workspace overview</span>
      </footer>
    </div>
  )
}

export default DashboardPage
