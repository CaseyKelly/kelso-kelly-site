# Kelso Kelly Site

The website for musician Kelso Kelly. Shows, photos and videos are managed in Google Calendar, Drive and Sheets; the site keeps its own copy in sync and listens for Google push notifications so changes appear quickly.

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
