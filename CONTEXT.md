# Kelso Kelly Site

The website for musician Kelso Kelly. Shows, photos and videos are managed in Google Calendar, Drive and Sheets; the site keeps its own copy in sync and listens for Google push notifications so changes appear quickly.

## Shows

**Show**:
One performance by Kelso, managed as an entry in the show calendar. Its date, start time and end time are always Mountain Time. It is upcoming until midnight Mountain Time on its day, then past.
_Avoid_: event, gig, concert

**All-day show**:
A Show the calendar gives a date but no start time.
_Avoid_: TBD show, untimed show

## Videos

**Featured video**:
The first video in the Videos sheet, shown on the home page. New uploads go in just below it, so it stays featured until someone moves it.
_Avoid_: pinned video, top video

## Content sync

**Source**:
The Google resource one kind of content is managed in: the show calendar, the photos folder or the Videos sheet. The Source is always right and the site's copy follows it. The videos folder is not a Source; it holds raw uploads on their way to YouTube.
_Avoid_: provider, feed, origin

**Content sync**:
Bringing the site's copy of one kind of content (shows, photos or videos) into line with its Source: adding what is new, updating what changed and removing what is gone.
_Avoid_: import, refresh, reconcile (reserved for Channels)

**Content sync run**:
One pass of Content sync for one kind of content, started by a push notification, a schedule or a person.
_Avoid_: job, sync job, pass

**Removal guard**:
The rule that stops a Content sync run from removing a large share of the site's copy at once, because that usually means the Source was read wrongly, not that the content is gone.
_Avoid_: deletion threshold, safety check, bulk-delete protection

**Held removal**:
Removals a Content sync run found but did not apply because the Removal guard stopped them. They are held again on every run until a person releases them or the items reappear in the Source.
_Avoid_: skipped deletion, blocked delete, pending delete

**Known venue**:
A place Kelso regularly plays, recognised by name in a show's title. It supplies the location only when the calendar event has none; a location in the calendar always wins, and private shows are never located this way.
_Avoid_: venue directory, default location, geocoding

## Push notifications

**Watch target**:
A Google resource the site wants push notifications for (the show calendar, the photos folder, the videos folder), together with the site endpoint those notifications are delivered to. Identified by its kind and the Google ID of the resource.
_Avoid_: webhook (for the target itself), watched folder, subscription

**Channel**:
One live Google watch on a Watch target. A Channel expires after a fixed lifetime set by Google, so a target is served by a succession of Channels over time; at any moment a target should have exactly one.
_Avoid_: webhook, subscription, watch

**Reconcile**:
Bringing the live Channels into line with the configured Watch targets: renewing Channels close to expiry, creating one for any target that has none, and retiring Channels that are duplicates or serve no configured target.
_Avoid_: renew (only one part of it), self-heal, sync (reserved for content sync)

**Push notification**:
Google's message that something in a Watch target changed. It says that there was a change, not what the change was.
_Avoid_: webhook, delivery, event

**Handshake**:
The first message Google sends on a new Channel, to confirm it is open. It carries no change.
_Avoid_: sync message (sync is reserved for content sync), ping

**Push receiver**:
What takes in Google's messages for a Watch target, refuses any that didn't come from one of the site's own Channels, and starts the work a change calls for.
_Avoid_: webhook, webhook handler, listener
