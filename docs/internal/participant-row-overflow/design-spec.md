# Participant Row Overflow — Design Spec

Nov 28, 2026 · @developer

## Scope

This fixes only the overflow/scroll behavior of the bottom participant row on the live interview stage, where the track currently stops mid-chip and leaves a partially visible card hanging off the container's edge.

**Not in scope:** chip placement and left-to-right order (observer, facilitator, then interviewees in their existing order) are unchanged from production. The generic person-silhouette icon used in the mockup's HTML is a placeholder only, standing in for whatever avatar/icon component production already renders per participant — it is not a new icon and is not to be swapped in.

## Chip container

| Property | Value |
| --- | --- |
| Background | `#101D2C` |
| Border | 1px solid, same stage-line border color used elsewhere on the artifact's dark interview stage: `#20344A` |
| Radius, padding, internal layout (avatar, name, role pill) | Unchanged from current production |

## Scroll and snap behavior

| Property | Value |
| --- | --- |
| Container | `scroll-snap-type: x mandatory` |
| Each chip | `scroll-snap-align: start` |
| Effect | Scrolling, dragging, trackpad swipe, or arrow-click can never leave the track resting mid-chip — it always settles with a full chip flush to the row's left edge |
| Input methods supported | Horizontal scroll/trackpad, click-drag, mouse wheel (vertical wheel delta maps to horizontal scroll), and the chevron buttons (below) |

## Edge fade masks

| Property | Value |
| --- | --- |
| Width | 36px |
| Treatment | Linear gradient from the stage background color to transparent, overlaid on the edge where content is hidden |
| Right mask | Visible by default whenever the row overflows and is not scrolled to its end |
| Left mask | Hidden at rest (first participant visible); appears once the row has scrolled away from the start |
| Transition | Opacity fades in/out (\~150ms) as each edge's scroll state changes, not an abrupt show/hide |

## Navigation chevrons

| Property | Value |
| --- | --- |
| Appearance | Small circular button, dark-panel fill, 1px stage-line border, revealed on hover of the row |
| Right chevron | Renders whenever the row overflows and has not reached its end; disabled and hidden once the last chip is in view |
| Left chevron | **Does not render at rest.** It only renders once the row's scroll behavior has been activated and the view has moved past the first participant — i.e. it exists solely to return to the first participant, and has nothing to do before that |
| Step size | One chip-width + gap per click, smooth-scrolled so it still lands on a snap point |

**Why the left chevron is conditional:** at rest, the first participant is already the leftmost visible chip, so a "go back to the start" control has no action to perform. Showing it only appears once scrolling has actually moved the view keeps the control meaningful every time it's visible, instead of rendering a disabled affordance by default.

## Acceptance criteria

- [ ] Participant order and each chip's internal layout/icon are identical to current production; only the row's container behavior changed
- [ ] Chip background renders as `#101D2C` with a `#20344A` border
- [ ] The row never comes to rest with a chip partially cut off, by any input method (scroll, drag, wheel, chevron)
- [ ] Right fade and right chevron are visible whenever unseen chips remain to the right, and disappear once the last chip is in view
- [ ] Left fade and left chevron are both absent at rest (first participant visible) and only appear after the row has scrolled away from the start
- [ ] No participant row renders a visible scrollbar
