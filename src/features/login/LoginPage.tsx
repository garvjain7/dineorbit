import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { selectLoginAccounts } from '../../core/selectors'
import { useDineOrbitStore } from '../../core/store'

function rolePath(role: string): string {
  if (role === 'Admin') return '/admin'
  if (role === 'Waiter') return '/staff'
  if (role === 'Cook') return '/kitchen'
  return '/manager'
}

export function LoginPage() {
  const signIn = useDineOrbitStore(state => state.signIn)
  const accounts = useDineOrbitStore(state => selectLoginAccounts(state.domain))
  const resetDemo = useDineOrbitStore(state => state.resetDemo)
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const result = signIn(username, password)
    if (!result.ok) { setError(result.error); return }
    setError('')
    navigate(rolePath(result.value), { replace: true })
  }

  return <main className="login-page">
    <section className="login-card">
      <Link className="back-link" to="/menu">← Guest menu</Link>
      <p className="eyebrow">Staff access</p>
      <h1>Sign in to DineOrbit</h1>
      <p className="login-intro">Use your staff user ID and password to open your work area.</p>
      <form className="login-form" onSubmit={submit}>
        <label>User ID<input autoComplete="username" name="username" value={username} onChange={event => setUsername(event.target.value)} required /></label>
        <label>Password<input autoComplete="current-password" name="password" type="password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="primary-button" type="submit">Sign in</button>
      </form>
      <details className="demo-accounts">
        <summary>Demo accounts</summary>
        <p>These fixed demo credentials are for this browser prototype.</p>
        <div className="demo-account-list">{accounts.map(account => <article key={`${account.role}-${account.username}`}>
          <div><strong>{account.role}</strong><span>User ID · {account.username}</span><span>Password · {account.password}</span></div>
          <button type="button" className="quiet-button login-use" onClick={() => { setUsername(account.username); setPassword(account.password); setError('') }}>Use</button>
        </article>)}</div>
      </details>
      <button type="button" className="restart-link" onClick={resetDemo}>Restart demo</button>
      <p className="prototype-note">Demo access is held in this tab only. It is not production authentication.</p>
    </section>
  </main>
}
