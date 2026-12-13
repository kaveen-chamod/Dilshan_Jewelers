import { useCallback, useEffect, useState } from 'react'
import { CircleCheck, CircleX, LoaderCircle, RefreshCw, Server } from 'lucide-react'
import { getHealth } from '../services/healthService.js'
import { api } from '../services/api.js'

const statusContent = {
  checking: {
    label: 'Checking connection',
    detail: 'Contacting the backend service.',
    Icon: LoaderCircle,
  },
  connected: {
    label: 'Connected',
    detail: 'The backend API is responding normally.',
    Icon: CircleCheck,
  },
  error: {
    label: 'Connection issue',
    detail: 'Could not reach the backend. Check that it is running and the API URL is correct.',
    Icon: CircleX,
  },
}

function BackendStatus() {
  const [status, setStatus] = useState('checking')
  const [lastChecked, setLastChecked] = useState(null)
  const [apiMessage, setApiMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const checkHealth = useCallback(async () => {
    try {
      const health = await getHealth()

      if (health.status !== 'ok') {
        throw new Error('The backend reported an unhealthy status.')
      }

      setApiMessage(health.message)
      setErrorMessage('')
      setStatus('connected')
    } catch (error) {
      setApiMessage('')
      setErrorMessage(
        error.response?.data?.message ||
          'Could not reach the backend. Check that it is running and the API URL is correct.',
      )
      setStatus('error')
    } finally {
      setLastChecked(new Date())
    }
  }, [])

  useEffect(() => {
    const initialCheck = window.setTimeout(checkHealth, 0)
    const intervalId = window.setInterval(() => {
      setStatus('checking')
      checkHealth()
    }, 30000)

    return () => {
      window.clearTimeout(initialCheck)
      window.clearInterval(intervalId)
    }
  }, [checkHealth])

  const content = statusContent[status]
  const StatusIcon = content.Icon
  const checkedAt = lastChecked
    ? lastChecked.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : 'Waiting for first check'

  return (
    <section
      className={`status-card status-card--${status}`}
      aria-labelledby="backend-status-title"
    >
      <div className="status-card__top">
        <span className="status-card__icon">
          <Server size={19} />
        </span>
        <span className={`status-pill status-pill--${status}`} role="status">
          <StatusIcon
            className={status === 'checking' ? 'icon-spin' : ''}
            size={15}
          />
          {content.label}
        </span>
      </div>

      <div className="status-card__heading">
        <div>
          <p className="eyebrow">SERVICE CONNECTION</p>
          <h2 id="backend-status-title">Backend API</h2>
        </div>
        <button
          className="icon-button"
          type="button"
          onClick={checkHealth}
          disabled={status === 'checking'}
          aria-label="Check backend connection again"
          title="Check connection"
        >
          <RefreshCw
            className={status === 'checking' ? 'icon-spin' : ''}
            size={16}
          />
        </button>
      </div>

      <p className="status-card__detail">
        {status === 'connected'
          ? apiMessage || content.detail
          : status === 'error'
            ? errorMessage || content.detail
            : content.detail}
      </p>

      <div className="status-card__meta">
        <div>
          <span>API BASE URL</span>
          <code>{api.defaults.baseURL}</code>
        </div>
        <div>
          <span>LAST CHECKED</span>
          <span className="status-card__time">{checkedAt}</span>
        </div>
      </div>
    </section>
  )
}

export default BackendStatus
