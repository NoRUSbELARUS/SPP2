class GraphQLClient {
  constructor(url = '/graphql') {
    this.url = url;
  }

  async request(query, variables = {}) {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables })
    });

    let payload;
    try {
      payload = await response.json();
    } catch (err) {
      throw new Error(`Сервер вернул не JSON (${response.status})`);
    }

    if (payload.errors && payload.errors.length) {
      throw new Error(payload.errors.map((error) => error.message).join('; '));
    }
    if (!payload.data) throw new Error('Пустой ответ GraphQL');
    return payload.data;
  }

  subscribe(query, onData, onError) {
    let socket = null;
    let closed = false;
    let retryTimer = null;
    let attempt = 0;

    const connect = () => {
      if (closed) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(
        `${protocol}//${window.location.host}/graphql`,
        'graphql-transport-ws'
      );

      socket.onopen = () => {
        attempt = 0;
        socket.send(JSON.stringify({ type: 'connection_init' }));
      };

      socket.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }

        if (message.type === 'connection_ack') {
          socket.send(JSON.stringify({
            id: 'live',
            type: 'subscribe',
            payload: { query }
          }));
        } else if (message.type === 'next' && message.payload?.data) {
          onData(message.payload.data);
        } else if (message.type === 'error') {
          onError?.(message.payload?.errors?.map((e) => e.message).join('; ') || 'Ошибка подписки');
        }
      };

      socket.onerror = () => socket?.close();

      socket.onclose = () => {
        if (closed) return;
        attempt += 1;
        const delay = Math.min(10000, 1000 * 2 ** Math.min(attempt, 4));
        retryTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return {
      close() {
        closed = true;
        clearTimeout(retryTimer);
        socket?.close();
      }
    };
  }
}

const gql = new GraphQLClient('/graphql');
