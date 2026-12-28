import { useState } from 'react'
import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import Dialog from '@/components/ui/Dialog'

describe('Dialog', () => {
  it('closes on an outside click only when asked to', () => {
    const Single = ({ outside }: { outside: boolean }) => {
      const [open, setOpen] = useState(true)
      return <Dialog isOpen={open} onClose={() => setOpen(false)} title="One" closeOnOutsideClick={outside}>x</Dialog>
    }
    const { unmount } = render(<Single outside={false} />)
    fireEvent.click(screen.getByRole('dialog').parentElement!)
    expect(screen.queryByRole('dialog')).not.toBeNull()
    unmount()
    render(<Single outside />)
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.queryByRole('dialog')).not.toBeNull()
    fireEvent.click(screen.getByRole('dialog').parentElement!)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
