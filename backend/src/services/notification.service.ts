import { Notification } from '../database/models/support.models';
import { emitToUser } from '../sockets/socketServer';

interface CreateNotificationInput {
  userId: string;
  title: string;
  message: string;
  type?: 'appointment' | 'queue' | 'billing' | 'ticket' | 'system';
  entityType?: string;
  entityId?: string;
}

export async function createAndEmitNotification(input: CreateNotificationInput) {
  const notification = await Notification.create({
    user: input.userId,
    title: input.title,
    message: input.message,
    type: input.type || 'appointment',
    entityType: input.entityType || '',
    entityId: input.entityId || '',
  });

  emitToUser(input.userId, 'notification:new', notification);
  return notification;
}
