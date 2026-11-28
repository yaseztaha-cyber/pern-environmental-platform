/* istanbul ignore file */
/**
 * OpenTelemetry distributed tracing initialization.
 *
 * Usage:
 *   OTEL_ENABLED=true node server.js          # enables tracing
 *   OTEL_EXPORTER_OTLP_ENDPOINT=http://collector:4318  # OTLP export
 *
 * This file must be required BEFORE any other imports so that HTTP
 * instrumentation patches the `http` / `https` modules early enough.
 */

'use strict';

const { NodeTracerProvider } = require('@opentelemetry/sdk-trace-node');
const { SimpleSpanProcessor } = require('@opentelemetry/sdk-trace-base');
const { ConsoleSpanExporter } = require('@opentelemetry/sdk-trace-base');
const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http');
const { Resource } = require('@opentelemetry/resources');
const { SemanticResourceAttributes } = require('@opentelemetry/semantic-conventions');

const resource = new Resource({
  [SemanticResourceAttributes.SERVICE_NAME]: 'pern-backend',
  [SemanticResourceAttributes.SERVICE_VERSION]: '3.1.0',
});

const provider = new NodeTracerProvider({ resource });

// Always export to console in dev
provider.addSpanProcessor(new SimpleSpanProcessor(new ConsoleSpanExporter()));

// In production, also export via OTLP if endpoint is configured
const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
if (otlpEndpoint) {
  try {
    const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
    provider.addSpanProcessor(
      new SimpleSpanProcessor(
        new OTLPTraceExporter({ url: `${otlpEndpoint}/v1/traces` }),
      ),
    );
  } catch {
    console.warn('[tracing] @opentelemetry/exporter-trace-otlp-http not installed — OTLP export disabled');
  }
}

// Register HTTP auto-instrumentation (Express is built on http)
const { registerInstrumentations } = require('@opentelemetry/instrumentation');
registerInstrumentations({
  instrumentations: [new HttpInstrumentation()],
});

provider.register();
console.log('[tracing] OpenTelemetry tracer provider registered');
