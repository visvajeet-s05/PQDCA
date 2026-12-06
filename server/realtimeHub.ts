import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  CameraConfigRecord,
  ClientWsMessage,
  OperationalEventRecord,
  PersistedObservationRow,
  ServerWsMessage,
  UnifiedOperationalState,
} from '../shared/operationalContract.ts';
import type { OperationalEngine } from './operationalEngine.ts';

export class RealtimeHub {
  private readonly wss: WebSocketServer;
  private readonly engine: OperationalEngine;

  constructor(httpServer: HttpServer, engine: OperationalEngine) {
    this.engine = engine;
    this.wss = new WebSocketServer({
      server: httpServer,
      path: '/ws/state',
    });

    this.wss.on('connection', (socket) => {
      this.engine.setWsClientCount(this.wss.clients.size);

      const initMsg: ServerWsMessage = {
        type: 'state:init',
        state: this.engine.getCurrentState(),
        events: this.engine.listEvents(60),
        cameras: this.engine.listCameras(),
        history: this.engine.listHistory(200),
      };
      this.sendTo(socket, initMsg);

      socket.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf-8')) as ClientWsMessage;
          if (!msg || typeof msg.type !== 'string') return;

          if (msg.type === 'ping') {
            this.sendTo(socket, {
              type: 'pong',
              serverTimeIso: new Date().toISOString(),
            });
            return;
          }

          if (msg.type === 'metrics:render3d') {
            this.engine.updateRender3dFps(msg.render3dFps);
            return;
          }

          if (msg.type === 'frame:ingest') {
            const result = this.engine.ingestFrame(msg.payload);
            this.broadcastStateUpdate(
              result.state,
              result.newEvents,
              result.newObservation
            );
          }
        } catch (err) {
          this.sendTo(socket, {
            type: 'error',
            message: err instanceof Error ? err.message : 'Invalid WS message',
          });
        }
      });

      socket.on('close', () => {
        this.engine.setWsClientCount(this.wss.clients.size);
      });
    });
  }

  private sendTo(socket: WebSocket, msg: ServerWsMessage): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(msg));
    }
  }

  private broadcast(msg: ServerWsMessage): void {
    const serialized = JSON.stringify(msg);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  broadcastStateUpdate(
    state: UnifiedOperationalState,
    newEvents: OperationalEventRecord[] = [],
    newObservation?: PersistedObservationRow
  ): void {
    this.broadcast({
      type: 'state:update',
      state,
      newEvents,
      newObservation,
    });
  }

  broadcastCameras(cameras: CameraConfigRecord[]): void {
    this.broadcast({
      type: 'cameras:updated',
      cameras,
    });
  }

  getClientCount(): number {
    return this.wss.clients.size;
  }

  close(): void {
    this.wss.close();
  }
}
