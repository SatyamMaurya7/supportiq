import { EventEmitter } from "events";

const bus = new EventEmitter();
bus.setMaxListeners(0);

export type RealtimeEvent = {
  type: "message.created" | "conversation.created" | "conversation.updated";
  data: unknown;
};

const key = (orgId: string) => `org:${orgId}`;

// Har event sirf ek organization ke channel par jata hai
export function publish(orgId: string, event: RealtimeEvent) {
  bus.emit(key(orgId), event);
}

export function subscribe(orgId: string, fn: (e: RealtimeEvent) => void) {
  bus.on(key(orgId), fn);
  return () => {
    bus.off(key(orgId), fn);
  };
}