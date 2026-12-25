import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'MedCare Enterprise Hospital & AI Assistance API',
      version: '2.0.0',
      description:
        'Enterprise REST API supporting Super Admin, Hospital Admin, Doctor, Receptionist, and Patient workflows plus Python AI/ML services.',
    },
    servers: [{ url: 'http://localhost:5000/api/v1', description: 'Local Development Server' }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./src/modules/**/*.ts'],
};

export const swaggerSpec = swaggerJsdoc(options);
