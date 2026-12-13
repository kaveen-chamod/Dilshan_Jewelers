import { Link } from 'react-router-dom'

function NotFoundPage() {
  return (
    <section className="not-found">
      <p className="eyebrow">404 · PAGE NOT FOUND</p>
      <h1>This page isn&apos;t here.</h1>
      <p>The address may be incorrect, or the page may have moved.</p>
      <Link className="button-link" to="/">
        Return to overview
      </Link>
    </section>
  )
}

export default NotFoundPage
