import { useEffect, useState } from 'react'
import './CountryLabel.css'

export function CountryLabel({ country, position, visible }) {
  const [show, setShow] = useState(false)
  
  useEffect(() => {
    setShow(visible && country)
  }, [visible, country])
  
  if (!show || !country) return null
  
  return (
    <div 
      className="country-label"
      style={{
        left: position?.x || 0,
        top: position?.y || 0,
        borderColor: country.color || '#00FF88'
      }}
    >
      <div className="country-label-header">
        <span className="country-label-name">{country.name}</span>
        <span 
          className="country-label-color" 
          style={{ color: country.color || '#00FF88' }}
        >
          ●
        </span>
      </div>
      {country.description && (
        <div className="country-label-description">{country.description}</div>
      )}
    </div>
  )
}
