# Kelso Kelly Site

The website for musician Kelso Kelly. Shows, photos and videos are managed in Google Calendar, Drive and Sheets; the site keeps its own copy in sync and listens for Google push notifications so changes appear quickly.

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
