import { CalendarPlus, ChevronDown, Navigation } from 'lucide-react';
import { directionsUrl, googleCalendarUrl, icsFilename, icsUrl, type ShowLike } from '@/lib/event-links';
import { cn } from '@/lib/utils';

const linkClass =
  'inline-flex items-center pointer-coarse:min-h-11 gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-zinc-300 transition-colors hover:bg-amber-500/10 hover:text-amber-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500';

/** "Add to calendar" and "Directions" links for an upcoming show. */
export function EventActions({ event, className }: { event: ShowLike; className?: string }): React.JSX.Element {
  const directions = directionsUrl(event);
  return (
    <div className={cn('flex flex-wrap items-start gap-1 -ml-2', className)}>
      <details className="group">
        <summary className={cn(linkClass, 'cursor-pointer list-none [&::-webkit-details-marker]:hidden')}>
          <CalendarPlus className="h-3.5 w-3.5" />
          Add to calendar
          <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-1 flex flex-wrap gap-1 pl-2">
          <a href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer" className={linkClass}>
            Google Calendar
          </a>
          <a href={icsUrl(event)} download={icsFilename(event)} className={linkClass}>
            Apple / Outlook (.ics)
          </a>
        </div>
      </details>
      {directions && (
        <a href={directions} target="_blank" rel="noopener noreferrer" className={linkClass}>
          <Navigation className="h-3.5 w-3.5" />
          Directions
        </a>
      )}
    </div>
  );
}
