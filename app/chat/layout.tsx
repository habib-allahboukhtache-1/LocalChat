import ChatSidebar from '@/components/ChatSidebar';

export const dynamic = 'force-dynamic';

export default function ChatLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-screen w-full bg-[var(--bg-base)] text-[var(--text-primary)] overflow-hidden font-sans">
      <ChatSidebar />
      {children}
    </div>
  );
}
