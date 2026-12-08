import { describe, expect, it } from 'vitest';
import {
  REDACTED,
  createRedactor,
  describeRejected,
} from '../../src/extension/src/logging/redactor.ts';
import { Logger, type LogSink } from '../../src/extension/src/logging/logger.ts';

/** FR-025 sensitive-value classes; research R14. The canary must never survive redaction (SC-008). */
const CANARY = 'OUTBOUNDLENS_CANARY_SECRET_9f3c';

function capture(): { sink: LogSink; lines: string[] } {
  const lines: string[] = [];
  const push = (line: string): void => {
    lines.push(line);
  };
  return { sink: { trace: push, debug: push, info: push, warn: push, error: push }, lines };
}

describe('redactor', () => {
  const redactor = createRedactor({ environmentValues: [CANARY, 'short'] });

  it.each([
    'password',
    'Pwd',
    'clientSecret',
    'accessToken',
    'ApiKey',
    'ConnectionString',
    'sas',
    'signature',
    'credential',
  ])('masks the value of a credential-named key: %s', (key) => {
    expect(redactor.fields({ [key]: CANARY })).toEqual({ [key]: REDACTED });
  });

  it('masks credential-named keys at any depth and keeps other metadata', () => {
    const fields = redactor.fields({
      type: 'host/ping',
      nested: { token: CANARY },
      durationMs: 12,
    });
    expect(fields).toEqual({ type: 'host/ping', nested: { token: REDACTED }, durationMs: 12 });
  });

  it('masks URL user information and query strings', () => {
    const text = redactor.text(
      `GET https://user:${CANARY}@api.example.com/v1/items?sig=${CANARY}&x=1 failed`,
    );
    expect(text).not.toContain(CANARY);
    expect(text).toContain('api.example.com/v1/items');
  });

  it.each([
    `Server=db;Database=app;User Id=sa;Password=${CANARY};`,
    `DefaultEndpointsProtocol=https;AccountName=acct;AccountKey=${CANARY};EndpointSuffix=core.windows.net`,
    `Endpoint=sb://bus.servicebus.windows.net/;SharedAccessKeyName=root;SharedAccessKey=${CANARY}`,
    `Host=localhost;Username=app;Pwd=${CANARY}`,
  ])('masks connection strings: %s', (value) => {
    expect(redactor.text(`connecting with ${value}`)).not.toContain(CANARY);
  });

  it('masks key=value and key: value credentials in free text', () => {
    expect(redactor.text(`token=${CANARY} and "secret": "${CANARY}"`)).not.toContain(CANARY);
  });

  it('masks environment-variable values wherever they appear', () => {
    expect(redactor.text(`the value ${CANARY}xyz was seen`)).not.toContain(CANARY);
    expect(redactor.text('a short value stays')).toBe('a short value stays');
  });

  it('masks raw configuration contents (multi-line text)', () => {
    const raw = `{\n  "Logging": { "LogLevel": "Information" },\n  "Upstream": "${CANARY}"\n}`;
    expect(redactor.text(raw)).toBe(REDACTED);
    expect(redactor.fields({ detail: raw })).toEqual({ detail: REDACTED });
  });

  it('records a rejected message as its sanitised type (≤ 64 characters) and a reason only', () => {
    expect(describeRejected('webview/unknown', 'type_not_allowed')).toEqual({
      type: 'webview/unknown',
      reason: 'type_not_allowed',
    });
    expect(describeRejected('x'.repeat(100), 'schema').type).toHaveLength(64);
    expect(describeRejected({ evil: CANARY }, 'not_object')).toEqual({
      type: '<non-string>',
      reason: 'not_object',
    });
    expect(describeRejected(`webview/${CANARY}`, 'schema').type).not.toContain(CANARY);
    expect(describeRejected('a"b\n<c>', 'schema').type).toBe('a?b??c?');
  });
});

describe('logger', () => {
  it('writes the event name and redacted fields as one line', () => {
    const { sink, lines } = capture();
    const logger = new Logger(sink, createRedactor({ environmentValues: [CANARY] }));

    logger.info('analyzer.health', { durationMs: 4, password: CANARY, note: `x ${CANARY}` });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^analyzer\.health \{/);
    expect(lines[0]).not.toContain(CANARY);
    expect(lines[0]).toContain('"durationMs":4');
  });

  it('logs a rejected message as type and reason only', () => {
    const { sink, lines } = capture();
    const logger = new Logger(sink, createRedactor());

    logger.rejected('webview.message_rejected', 'webview/evil', 'type_not_allowed');

    expect(lines).toEqual([
      'webview.message_rejected {"type":"webview/evil","reason":"type_not_allowed"}',
    ]);
  });

  it('forwards analyzer stderr JSON as a redacted record and truncates other text to 512 characters', () => {
    const { sink, lines } = capture();
    const logger = new Logger(sink, createRedactor({ environmentValues: [CANARY] }));

    logger.analyzerStderr(
      JSON.stringify({
        ts: 't',
        level: 'error',
        event: 'request.handled',
        fields: { token: CANARY },
      }),
    );
    logger.analyzerStderr(`plain ${CANARY} ${'y'.repeat(1000)}`);

    expect(lines[0]).toMatch(/^analyzer\.stderr \{/);
    expect(lines[0]).toContain('"event":"request.handled"');
    expect(lines.join('\n')).not.toContain(CANARY);
    expect(lines[1]?.length).toBeLessThan(700);
  });
});
