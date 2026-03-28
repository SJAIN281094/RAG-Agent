/**
 * PicoClaw Pico Protocol WebSocket client.
 *
 * Uses the global WebSocket (available in Electron-based IDEs like
 * Cursor and VS Code) with a fallback to the 'ws' npm package for
 * pure Node.js environments.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const WS: typeof WebSocket = (globalThis as any).WebSocket ?? require('ws');

export interface PicoMessage {
    type: string;
    id?: string;
    session_id?: string;
    timestamp?: number;
    payload?: Record<string, any>;
}

export type MessageHandler = (msg: PicoMessage) => void;
export type ConnectionChangeHandler = (connected: boolean) => void;

export class PicoClient {
    private ws: WebSocket | null = null;
    private gatewayUrl: string;
    private token: string;
    private sessionId: string;
    private handlers: Map<string, MessageHandler[]> = new Map();
    private connectionChangeHandlers: ConnectionChangeHandler[] = [];
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private connected = false;
    private autoReconnect = true;

    constructor(gatewayUrl: string, token: string) {
        this.gatewayUrl = gatewayUrl.replace(/\/$/, '');
        this.token = token;
        this.sessionId = `pico-${Date.now().toString(36)}`;
    }

    async connect(): Promise<void> {
        return new Promise((resolve, reject) => {
            const url = `${this.gatewayUrl}/pico/ws?session_id=${this.sessionId}&token=${this.token}`;
            const ws = new WS(url);
            this.ws = ws;

            ws.onopen = () => {
                this.setConnected(true);
                console.log('PicoClaw: connected, session=' + this.sessionId);
                resolve();
            };

            ws.onmessage = (event: MessageEvent) => {
                try {
                    const data = typeof event.data === 'string'
                        ? event.data
                        : event.data.toString();
                    const msg: PicoMessage = JSON.parse(data);
                    this.dispatch(msg);
                } catch (err) {
                    console.error('PicoClaw: parse error', err);
                }
            };

            ws.onclose = () => {
                this.setConnected(false);
                console.log('PicoClaw: disconnected');
                if (this.autoReconnect) {
                    this.scheduleReconnect();
                }
            };

            ws.onerror = (event: Event) => {
                if (!this.connected) {
                    reject(new Error('WebSocket connection failed'));
                }
                console.error('PicoClaw: ws error', event);
            };
        });
    }

    async switchSession(newSessionId: string): Promise<void> {
        this.autoReconnect = false;
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        this.ws?.close();
        this.ws = null;
        this.sessionId = newSessionId;
        this.autoReconnect = true;
        await this.connect();
    }

    sendMessage(content: string): void {
        if (!this.ws || !this.connected) {
            throw new Error('Not connected to PicoClaw gateway');
        }
        const msg: PicoMessage = {
            type: 'message.send',
            session_id: this.sessionId,
            timestamp: Date.now(),
            payload: { content },
        };
        this.ws.send(JSON.stringify(msg));
    }

    on(type: string, handler: MessageHandler): void {
        const list = this.handlers.get(type) || [];
        list.push(handler);
        this.handlers.set(type, list);
    }

    onAny(handler: MessageHandler): void {
        this.on('*', handler);
    }

    onConnectionChange(handler: ConnectionChangeHandler): void {
        this.connectionChangeHandlers.push(handler);
    }

    private setConnected(value: boolean): void {
        this.connected = value;
        for (const h of this.connectionChangeHandlers) {
            h(value);
        }
    }

    private dispatch(msg: PicoMessage): void {
        const specific = this.handlers.get(msg.type) || [];
        const wildcard = this.handlers.get('*') || [];
        for (const h of [...specific, ...wildcard]) {
            h(msg);
        }
    }

    private scheduleReconnect(): void {
        if (this.reconnectTimer) return;
        this.reconnectTimer = setTimeout(async () => {
            this.reconnectTimer = null;
            try {
                await this.connect();
            } catch {
                this.scheduleReconnect();
            }
        }, 3000);
    }

    get isConnected(): boolean {
        return this.connected;
    }

    get session(): string {
        return this.sessionId;
    }

    setSessionId(id: string): void {
        this.sessionId = id;
    }

    dispose(): void {
        this.autoReconnect = false;
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
        }
        this.ws?.close();
        this.ws = null;
    }
}
