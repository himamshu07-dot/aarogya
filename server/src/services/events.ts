import type { Response } from 'express';

export interface RealtimeEvent {
  type:
    | 'ambulance_update'
    | 'ambulance_location'
    | 'hospital_alert'
    | 'appointment_update'
    | 'availability_update';
  payload: unknown;
  timestamp: string;
}

class EventBus {
  private clients = new Set<Response>();

  subscribe(res: Response): () => void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);

    this.clients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // Ignore broken pipe
      }
    }, 20_000);

    return () => {
      clearInterval(keepAlive);
      this.clients.delete(res);
    };
  }

  emit(type: RealtimeEvent['type'], payload: unknown): void {
    const event: RealtimeEvent = {
      type,
      payload,
      timestamp: new Date().toISOString(),
    };
    const data = `data: ${JSON.stringify(event)}\n\n`;
    for (const client of this.clients) {
      try {
        client.write(data);
      } catch {
        this.clients.delete(client);
      }
    }
  }
}

export const eventBus = new EventBus();
