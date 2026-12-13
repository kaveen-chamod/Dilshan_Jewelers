import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'

function PasswordField({
  id,
  label = 'Password',
  value,
  onChange,
  autoComplete = 'current-password',
  required = true,
  minLength,
  maxLength = 72,
}) {
  const [isVisible, setIsVisible] = useState(false)

  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input
          id={id}
          name={id}
          type={isVisible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          required={required}
          minLength={minLength}
          maxLength={maxLength}
        />
        <button
          className="password-input__toggle"
          type="button"
          onClick={() => setIsVisible((visible) => !visible)}
          aria-label={isVisible ? 'Hide password' : 'Show password'}
          aria-pressed={isVisible}
        >
          {isVisible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  )
}

export default PasswordField
