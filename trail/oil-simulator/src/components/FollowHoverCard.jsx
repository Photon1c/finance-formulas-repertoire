import { useEffect, useState } from 'react'
import './FollowHoverCard.css'

export function FollowHoverCard({ data, position, visible }) {
  const [offset, setOffset] = useState({ x: 15, y: 15 })
  
  useEffect(() => {
    // Offset card from cursor to prevent blocking
    setOffset({ x: 15, y: 15 })
  }, [position])
  
  if (!visible || !data) return null
  
  const cardPosition = {
    left: position?.x ? position.x + offset.x : 0,
    top: position?.y ? position.y + offset.y : 0
  }
  
  return (
    <div 
      className="follow-hover-card"
      style={cardPosition}
    >
      <div className="follow-card-header">
        <span className="follow-card-title">{data.title || data.name || 'Info'}</span>
        {data.color && (
          <span 
            className="follow-card-color" 
            style={{ color: data.color }}
          >
            ●
          </span>
        )}
      </div>
      {data.subtitle && (
        <div className="follow-card-subtitle">{data.subtitle}</div>
      )}
      {data.details && (
        <div className="follow-card-details">
          {Object.entries(data.details).map(([key, value]) => (
            <div key={key} className="follow-card-detail-item">
              <span className="follow-card-detail-label">{key}:</span>
              <span className="follow-card-detail-value">{value}</span>
            </div>
          ))}
        </div>
      )}
      {data.description && (
        <div className="follow-card-description">{data.description}</div>
      )}
    </div>
  )
}
