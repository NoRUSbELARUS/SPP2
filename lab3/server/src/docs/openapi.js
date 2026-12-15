const productProperties = {
  id: { type: 'integer', example: 1 },
  name: { type: 'string', example: 'Смартфон' },
  description: { type: 'string', example: 'Телефон с хорошей камерой' },
  price: { type: 'number', format: 'float', example: 19990 },
  category: {
    type: 'string',
    enum: ['электроника', 'одежда', 'продукты', 'другое'],
    example: 'электроника',
  },
  imageUrl: {
    type: 'string',
    nullable: true,
    example: '/api/products/1/image',
  },
  createdAt: { type: 'string', format: 'date-time' },
};

const inputSchema = (withFile) => ({
  type: 'object',
  required: ['name', 'price', 'category'],
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 100 },
    description: { type: 'string', maxLength: 500 },
    price: { type: 'number', exclusiveMinimum: 0 },
    category: {
      type: 'string',
      enum: ['электроника', 'одежда', 'продукты', 'другое'],
    },
    ...(withFile
      ? {
          image: {
            type: 'string',
            format: 'binary',
            description: 'JPEG, PNG или WebP, не более 5 МБ',
          },
        }
      : {}),
  },
});

const bodyByFormat = (description) => ({
  description,
  required: true,
  content: {
    'application/json': { schema: inputSchema(false) },
    'multipart/form-data': { schema: inputSchema(true) },
  },
});

const errorResponse = {
  description: 'Ошибка запроса',
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'FORBIDDEN' },
              message: { type: 'string' },
              requestId: { type: 'string', format: 'uuid' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    field: { type: 'string' },
                    message: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

const idParam = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'ID товара',
  schema: { type: 'integer', minimum: 1 },
};

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'SPPLab — REST API товаров',
    version: '2.0.0',
    description:
      'CRUD-операции над товарами + ролевая модель доступа на временных ключах (JWT). ' +
      'Все запросы /api требуют заголовок Authorization: Bearer <token>.',
  },
  servers: [{ url: '/api', description: 'Через прокси nginx или напрямую' }],
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/login': {
      post: {
        summary: 'Вход: получить временный ключ на 15 минут',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Токен и данные пользователя' },
          401: errorResponse,
          422: errorResponse,
          429: { ...errorResponse, description: 'Слишком много попыток входа' },
        },
      },
    },
    '/auth/me': {
      get: {
        summary: 'Текущий пользователь и его роль',
        responses: { 200: { description: 'Пользователь' }, 401: errorResponse },
      },
    },
    '/auth/logout': {
      post: {
        summary: 'Отозвать текущий ключ',
        responses: { 204: { description: 'Сессия закрыта' }, 401: errorResponse },
      },
    },
    '/auth/sessions': {
      get: {
        summary: 'Список активных подключений пользователя',
        responses: { 200: { description: 'Сессии' }, 401: errorResponse },
      },
      delete: {
        summary: 'Закрыть все свои подключения',
        responses: { 200: { description: 'Готово' }, 401: errorResponse },
      },
    },
    '/auth/forgot': {
      post: {
        summary: 'Запросить ссылку восстановления (всегда 202)',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: { email: { type: 'string', format: 'email' } },
              },
            },
          },
        },
        responses: { 202: { description: 'Письмо отправлено, если аккаунт есть' }, 429: errorResponse },
      },
    },
    '/auth/reset': {
      post: {
        summary: 'Установить новый пароль по одноразовому ключу',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'password'],
                properties: {
                  token: { type: 'string' },
                  password: { type: 'string', minLength: 8 },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Пароль изменён' }, 400: errorResponse, 422: errorResponse },
      },
    },
    '/admin/users': {
      get: {
        summary: 'Список пользователей (только admin)',
        responses: { 200: { description: 'Пользователи' }, 403: errorResponse },
      },
    },
    '/admin/sessions': {
      get: {
        summary: 'Все активные сессии (только admin)',
        responses: { 200: { description: 'Сессии' }, 403: errorResponse },
      },
    },
    '/products': {
      get: {
        summary: 'Список товаров',
        responses: {
          200: {
            description: 'Массив товаров',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/Product' },
                },
              },
            },
          },
        },
      },
      post: {
        summary: 'Создать товар',
        description: 'Принимает JSON или multipart/form-data с полем image.',
        requestBody: bodyByFormat('Данные нового товара'),
        responses: {
          201: {
            description: 'Товар создан',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Product' },
              },
            },
          },
          400: errorResponse,
          415: errorResponse,
        },
      },
    },
    '/products/{id}': {
      parameters: [idParam],
      get: {
        summary: 'Получить товар по ID',
        responses: {
          200: {
            description: 'Товар',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Product' },
              },
            },
          },
          404: errorResponse,
        },
      },
      put: {
        summary: 'Обновить товар',
        requestBody: bodyByFormat('Новые данные товара'),
        responses: {
          200: {
            description: 'Товар обновлён',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Product' },
              },
            },
          },
          400: errorResponse,
          404: errorResponse,
        },
      },
      delete: {
        summary: 'Удалить товар',
        responses: {
          200: { description: 'Товар удалён' },
          404: errorResponse,
        },
      },
    },
    '/products/{id}/image': {
      parameters: [idParam],
      get: {
        summary: 'Скачать изображение товара',
        description:
          'Публичный ресурс без ключа: тег <img> не умеет отправлять Authorization.',
        security: [],
        responses: {
          200: {
            description: 'Файл изображения',
            content: { 'image/*': { schema: { type: 'string', format: 'binary' } } },
          },
          404: errorResponse,
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Временный ключ, выдаётся на /auth/login на 15 минут',
      },
    },
    schemas: {
      Product: { type: 'object', properties: productProperties },
    },
  },
};
