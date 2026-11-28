const swaggerJsdoc = require('swagger-jsdoc');
const options = {
  definition: {
    openapi: '3.0.0',
    info: { title: 'PERN Environmental Monitoring API', version: '3.0.0', description: 'REST API for environmental sensor data, devices, alerts, AI/ML, and user management.' },
    servers: [{ url: '/api', description: 'API v3' }],
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        SensorReading: { type: 'object', properties: { id: {type:'string'}, sensorId: {type:'string'}, value: {type:'number'}, unit: {type:'string'}, timestamp: {type:'string', format:'date-time'} } },
        Device: { type: 'object', properties: { id: {type:'string'}, name: {type:'string'}, type: {type:'string'}, status: {type:'string'} } },
        Alert: { type: 'object', properties: { id: {type:'string'}, sensorId: {type:'string'}, type: {type:'string'}, severity: {type:'string'}, message: {type:'string'} } },
      }
    }
  },
  apis: ['./routes/*.js']
};
module.exports = swaggerJsdoc(options);
