'use client'

import { MessageCircle } from 'lucide-react'
import { useAitorChat } from '@/contexts/AitorChatContext'
import { usePathname } from 'next/navigation'

export default function AitorChatButton() {
  const { openChat, isOpen, isMinimized } = useAitorChat()
  const pathname = usePathname()

  // Don't show on the AI advisor page itself (to avoid confusion)
  if (pathname === '/ai-advisor') {
    return null
  }

  // Don't double-stack with the open dialog or the minimized pill (both render
  // their own fixed-bottom-right surface).
  if (isOpen || isMinimized) {
    return null
  }

  return (
    <button
      onClick={() => openChat()}
      className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 flex items-center gap-2 bg-zen-moss-600 hover:bg-zen-moss-700 text-white px-4 py-3 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 group min-h-[44px]"
      aria-label="Ask Aitor - your gardening assistant"
    >
      <MessageCircle className="w-5 h-5" aria-hidden="true" />
      <span className="text-sm font-medium hidden sm:inline">Ask Aitor</span>
    </button>
  )
}
