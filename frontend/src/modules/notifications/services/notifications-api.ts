import { notificationPaths, type NotificationEventConfig, type NotificationInbox, type NotificationSettings } from '@sipl/shared';
import { data } from '@/services/api-data';
import { httpClient } from '@/services/http-client';

export const fetchInbox = () => data<NotificationInbox>(httpClient.get(notificationPaths.inbox));
export const markNotificationRead = (id: string) => data<NotificationInbox>(httpClient.post(notificationPaths.read(id)));
export const markAllRead = () => data<NotificationInbox>(httpClient.post(notificationPaths.readAll));
export const fetchNotificationSettings = () => data<NotificationSettings>(httpClient.get(notificationPaths.settings));
export const saveNotificationSettings = (input: { email: boolean; events: NotificationEventConfig[] }) => data<NotificationSettings>(httpClient.put(notificationPaths.settings, input));
