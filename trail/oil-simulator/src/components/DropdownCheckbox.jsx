import { useState, useRef, useEffect } from 'react'
import './DropdownCheckbox.css'

/**
 * Dropdown checkbox component for multi-select with select all/deselect all
 */
export function DropdownCheckbox({ 
  label, 
  options, 
  selectedValues, 
  onChange, 
  getLabel = (opt) => opt.name || opt,
  getValue = (opt) => opt.key || opt
}) {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef(null)
  
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])
  
  const selectedCount = selectedValues.length
  const allSelected = options.length > 0 && selectedValues.length === options.length
  const someSelected = selectedValues.length > 0 && selectedValues.length < options.length
  
  const handleSelectAll = () => {
    if (allSelected) {
      onChange([])
    } else {
      onChange(options.map(opt => getValue(opt)))
    }
  }
  
  const handleToggle = (value) => {
    if (selectedValues.includes(value)) {
      onChange(selectedValues.filter(v => v !== value))
    } else {
      onChange([...selectedValues, value])
    }
  }
  
  return (
    <div className="dropdown-checkbox-container" ref={dropdownRef}>
      <label className="dropdown-checkbox-label">{label}:</label>
      <div 
        className="dropdown-checkbox-trigger"
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className="dropdown-checkbox-text">
          {selectedCount === 0 
            ? 'None selected'
            : selectedCount === 1
            ? getLabel(options.find(opt => getValue(opt) === selectedValues[0])) || selectedValues[0]
            : `${selectedCount} selected`
          }
        </span>
        <span className="dropdown-checkbox-arrow">{isOpen ? '▲' : '▼'}</span>
      </div>
      
      {isOpen && (
        <div className="dropdown-checkbox-menu">
          <div className="dropdown-checkbox-actions">
            <button 
              className="dropdown-checkbox-action-btn"
              onClick={handleSelectAll}
            >
              {allSelected ? 'Deselect All' : 'Select All'}
            </button>
          </div>
          <div className="dropdown-checkbox-options">
            {options.map((option, idx) => {
              const value = getValue(option)
              const isSelected = selectedValues.includes(value)
              return (
                <label key={idx} className="dropdown-checkbox-option">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleToggle(value)}
                  />
                  <span className="dropdown-checkbox-option-label">
                    {getLabel(option)}
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
