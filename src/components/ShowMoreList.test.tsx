// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShowMoreList } from './ShowMoreList';

function renderList(total: number): void {
  render(
    <ShowMoreList initialCount={2} step={3} buttonLabel="Show more">
      {Array.from({ length: total }, (_, i) => (
        <p key={i}>Item {i + 1}</p>
      ))}
    </ShowMoreList>
  );
}

const showMore = (): HTMLElement | null => screen.queryByRole('button', { name: 'Show more' });

describe('ShowMoreList', () => {
  it('adds a step of items per click until all are shown, then removes the button', async () => {
    renderList(6);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    await userEvent.click(showMore()!);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);

    await userEvent.click(showMore()!);
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(showMore()).toBeNull();
  });

  it('has no button when everything already fits', () => {
    renderList(2);
    expect(showMore()).toBeNull();
  });

  it('moves focus to the first item each click adds', async () => {
    renderList(6);
    await userEvent.click(showMore()!);
    expect(screen.getAllByRole('listitem')[2]).toHaveFocus();

    await userEvent.click(showMore()!);
    expect(screen.getAllByRole('listitem')[5]).toHaveFocus();
  });
});
