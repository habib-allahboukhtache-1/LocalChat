import ChatArea from '@/components/ChatArea';
import { prisma } from '@/lib/prisma';
import { notFound } from 'next/navigation';

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  const conversation = await prisma.conversation.findUnique({
    where: { id: resolvedParams.id },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!conversation) {
    notFound();
  }

  // Convert to plain objects to pass to client component safely
  const initialMessages = conversation.messages.map(m => ({
    role: m.role as 'user' | 'assistant',
    content: m.content,
  }));

  return <ChatArea conversationId={conversation.id} initialMessages={initialMessages} />;
}
