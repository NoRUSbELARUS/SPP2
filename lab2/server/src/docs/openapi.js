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
              message: { type: 'string' },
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
    version: '1.0.0',
    description:
      'CRUD-операции над товарами. Данные — JSON, файлы — multipart/form-data.',
  },
  servers: [{ url: '/api', description: 'Через прокси nginx или напрямую' }],
  paths: {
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
    schemas: {
      Product: { type: 'object', properties: productProperties },
    },
  },
};
