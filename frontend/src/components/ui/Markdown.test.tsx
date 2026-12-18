import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Markdown, parseMarkdown } from './Markdown';

const ANSWER = [
  'West generated the **highest revenue** at `$1,200`.',
  '',
  '**Key insights**',
  '- West leads with 40% share',
  '- East grew 12%',
  '',
  '1. First step',
  '2. Second step',
  '',
  '| region | revenue |',
  '| --- | ---: |',
  '| West | 1200 |',
  '',
  '```sql',
  'SELECT region, SUM(revenue) FROM ds_1 GROUP BY 1',
  '```',
].join('\n');

describe('Markdown', () => {
  it('parses paragraphs, lists, tables and fenced code', () => {
    expect(parseMarkdown(ANSWER).map((block) => block.kind)).toEqual([
      'paragraph',
      'paragraph',
      'list',
      'list',
      'table',
      'code',
    ]);
  });

  it('renders formatted elements and offers SQL actions', async () => {
    const user = userEvent.setup();
    const onRunSql = vi.fn();
    render(<Markdown content={ANSWER} onRunSql={onRunSql} />);

    expect(screen.getByText('highest revenue').tagName).toBe('STRONG');
    expect(screen.getByText('$1,200').tagName).toBe('CODE');
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('table')).toHaveTextContent('West');
    expect(screen.getByText(/SELECT region/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /open in sql runner/i }));
    expect(onRunSql).toHaveBeenCalledWith('SELECT region, SUM(revenue) FROM ds_1 GROUP BY 1');
  });

  it('never interprets HTML in model output', () => {
    const { container } = render(<Markdown content={'<img src=x onerror="alert(1)"> **ok**'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(/<img src=x/)).toBeInTheDocument();
  });

  it('only links http(s) URLs', () => {
    render(<Markdown content={'[docs](https://example.com) and [bad](javascript:alert(1))'} />);
    expect(screen.getByRole('link', { name: 'docs' })).toHaveAttribute('href', 'https://example.com');
    expect(screen.queryByRole('link', { name: 'bad' })).not.toBeInTheDocument();
  });
});
