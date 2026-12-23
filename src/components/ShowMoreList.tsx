'use client';

import { Children, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';

interface ShowMoreListProps {
  children: React.ReactNode;
  /** Items shown before the first click. */
  initialCount: number;
  /** Items each click adds. */
  step: number;
  buttonLabel: string;
}

export function ShowMoreList({ children, initialCount, step, buttonLabel }: ShowMoreListProps): React.JSX.Element {
  const items = Children.toArray(children);
  const [visibleCount, setVisibleCount] = useState(initialCount);
  const firstNewItemRef = useRef<HTMLLIElement>(null);

  // The last click removes the button, which would drop keyboard focus back to
  // the top of the page, so every click moves focus to the first item it added.
  useEffect(() => {
    if (visibleCount > initialCount) firstNewItemRef.current?.focus({ preventScroll: true });
  }, [visibleCount, initialCount]);

  return (
    <>
      <ul className="space-y-4">
        {items.slice(0, visibleCount).map((item, index) => {
          const isFirstNew = visibleCount > initialCount && index === visibleCount - step;
          return (
            <li
              key={index}
              ref={isFirstNew ? firstNewItemRef : undefined}
              tabIndex={isFirstNew ? -1 : undefined}
              className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            >
              {item}
            </li>
          );
        })}
      </ul>
      {visibleCount < items.length && (
        <div className="mt-8 text-center">
          <Button variant="outline" onClick={() => setVisibleCount((count) => count + step)}>
            {buttonLabel}
          </Button>
        </div>
      )}
    </>
  );
}
