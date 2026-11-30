// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { Reveal } from './Reveal';

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void;
let observers: { callback: Callback; disconnect: ReturnType<typeof vi.fn> }[] = [];

function setTop(top: number): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
}

function setReducedMotion(reduce: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce') }));
}

beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      disconnect = vi.fn();
      constructor(callback: Callback) {
        observers.push({ callback, disconnect: this.disconnect });
      }
      observe(): void {}
    }
  );
  setReducedMotion(false);
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renderReveal = () =>
  render(
    <Reveal delay={200}>
      <p>Hello</p>
    </Reveal>
  );

describe('Reveal', () => {
  it('hides content below the fold until it scrolls into view', () => {
    setTop(1500);
    renderReveal();
    const wrapper = screen.getByText('Hello').parentElement!;
    expect(wrapper).toHaveClass('reveal', 'reveal-pending');
    expect(wrapper.style.transitionDelay).toBe('200ms');

    act(() => observers[0].callback([{ isIntersecting: false }]));
    expect(wrapper).toHaveClass('reveal-pending');

    act(() => observers[0].callback([{ isIntersecting: true }]));
    expect(wrapper).not.toHaveClass('reveal-pending');
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  it('never hides content that is already on screen', () => {
    setTop(100);
    renderReveal();
    expect(screen.getByText('Hello').parentElement).not.toHaveClass('reveal-pending');
    expect(observers).toHaveLength(0);
  });

  it('does nothing for visitors who prefer reduced motion', () => {
    setTop(1500);
    setReducedMotion(true);
    renderReveal();
    expect(screen.getByText('Hello').parentElement).not.toHaveClass('reveal-pending');
    expect(observers).toHaveLength(0);
  });
});
