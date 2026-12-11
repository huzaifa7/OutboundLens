import { cleanup, render } from '@testing-library/react';
import { ReactFlow } from '@xyflow/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';

describe('React Flow under jsdom', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('renders an empty graph', () => {
    const { container } = render(
      <div style={{ width: 1000, height: 800 }}>
        <ReactFlow nodes={[]} edges={[]} />
      </div>,
    );

    expect(container.querySelector('.react-flow')).not.toBeNull();
  });
});
