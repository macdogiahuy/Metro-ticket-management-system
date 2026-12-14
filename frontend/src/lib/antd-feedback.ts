import { useEffect } from 'react';
import { App } from 'antd';

/**
 * antd v6 warns when the static `message`/`notification` helpers are called because they
 * cannot read the ConfigProvider theme. Mirror the statics into a mutable facade that the
 * `<App>` provider fills in, so existing `message.success(...)` call sites stay unchanged.
 */
type MessageApi = ReturnType<typeof App.useApp>['message'];
type NotificationApi = ReturnType<typeof App.useApp>['notification'];

const fallback: MessageApi = {
  open: () => undefined as never,
  success: () => undefined as never,
  error: () => undefined as never,
  info: () => undefined as never,
  warning: () => undefined as never,
  loading: () => undefined as never,
  destroy: () => undefined,
};

export const message: MessageApi = { ...fallback };
export const notification: Partial<NotificationApi> = {};

/** Mount inside `<ConfigProvider>`; keeps the facade bound to the live themed instance. */
export function AppMessageBridge() {
  const { message: themedMessage, notification: themedNotification } = App.useApp();
  useEffect(() => {
    message.open = themedMessage.open;
    message.success = themedMessage.success;
    message.error = themedMessage.error;
    message.info = themedMessage.info;
    message.warning = themedMessage.warning;
    message.loading = themedMessage.loading;
    message.destroy = themedMessage.destroy;
    Object.assign(notification, themedNotification);
  }, [themedMessage, themedNotification]);
  return null;
}
