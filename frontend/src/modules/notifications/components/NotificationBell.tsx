import { BellOutlined } from '@ant-design/icons';
import type { NotificationInbox, NotificationView } from '@sipl/shared';
import { Badge, Button, Popover } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDateTime } from '@/modules/leads/format';
import { fetchInbox, markAllRead, markNotificationRead } from '@/modules/notifications/services/notifications-api';
import { linkOf } from '@/modules/reports/report-format';

const EVERY_MS = 60_000;

/** The header bell: unread count, latest notifications, and a jump to the record. */
export function NotificationBell() {
  const navigate = useNavigate();
  const [inbox, setInbox] = useState<NotificationInbox | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.visibilityState === 'visible') {
        void fetchInbox()
          .then((next) => live && setInbox(next))
          .catch(() => undefined);
      }
    };
    load();
    const timer = setInterval(load, EVERY_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [open]);

  const openItem = (item: NotificationView) => {
    setOpen(false);
    if (!item.read) void markNotificationRead(item.id).then(setInbox).catch(() => undefined);
    const to = linkOf(item.link);
    if (to) navigate(to);
  };
  const unread = inbox?.unread ?? 0;
  const list = (
    <div className="note-panel">
      <div className="note-head">
        <strong>Notifications</strong>
        {unread > 0 ? (
          <Button type="link" size="small" onClick={() => void markAllRead().then(setInbox).catch(() => undefined)}>
            Mark all read
          </Button>
        ) : null}
      </div>
      {inbox?.notifications.length ? (
        <ul>
          {inbox.notifications.map((item) => (
            <li key={item.id}>
              <button type="button" className={item.read ? '' : 'is-unread'} onClick={() => openItem(item)}>
                <strong>{item.title}</strong>
                {item.body ? <span>{item.body}</span> : null}
                <small>
                  {item.read ? '' : 'New · '}
                  {formatDateTime(item.createdAt)}
                </small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="lead-empty">{inbox ? 'No notifications yet.' : 'Notifications could not be loaded.'}</p>
      )}
    </div>
  );
  return (
    <Popover content={list} trigger="click" placement="bottomRight" open={open} onOpenChange={setOpen}>
      <button type="button" className="header-bell" aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}>
        <Badge count={unread} size="small" overflowCount={99} offset={[6, -4]}>
          <BellOutlined />
        </Badge>
      </button>
    </Popover>
  );
}
