import { prisma } from '@/lib/prisma';
import SidebarClient from './SidebarClient';

export default async function ChatSidebar() {
  const conversations = await prisma.conversation.findMany({
    orderBy: { updatedAt: 'desc' },
  });

  return <SidebarClient initialConversations={conversations} />;
}
