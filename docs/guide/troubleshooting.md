# Troubleshooting

## Nothing happens when I press Play

- **Is anything set to act?** A diagram made only of passive nodes does nothing. Sources,
  drains and converters are automatic when created; a pool is not. Look for the `*` mark.
- **Is there a warning count in the toolbar?** A label that cannot be understood stops that
  connection from working. Hover the count to read the error.
- **Has the run already ended?** Press `Esc` to reset it.

## A node never fires

- **An activator is false.** The node can only act while every activator pointing at it is
  true.
- **It is all-or-nothing and something is missing.** A node marked `&` moves nothing unless
  every amount is available. Check each of its inputs.
- **It is passive and nothing triggers it.** Make it automatic, or draw a trigger to it.
- **It is interactive and you are in a batch run.** Its auto-play chance may be 0%.

## Resources arrive one step later than I expected

Resources leave a pool immediately but arrive at the end of the round. A unit that enters a
pool on one step can be taken from it on the next step at the earliest. This is intended: it
keeps the result independent of the order in which nodes happen to act.

## My trigger does not fire

A trigger fires only when its source **succeeded**: everything it asked for moved, and at
least one unit moved. A purchase the player could not afford triggers nothing.

## My modifier has no effect

A modifier only changes a register or a resource connection. If it points at a pool, it does
nothing, and the inspector says so. With the state tool active, drag from the source node and
release on the **label** of the connection you want to change.

## A formula says "Unknown name"

The name does not match any node or variable. Check the exact spelling under the node's
**Label** field in the inspector: spaces become underscores, and upper and lower case matter.

## Two runs with the same settings give the same result

That is the seed at work: the same seed and the same clicks always produce the same run.
Change the **Seed** in the diagram settings for a different one, or use a batch run to see
many at once.

## The batch results look wrong after I changed something

Batch results describe the diagram as it was when the batch ran. Run it again after an edit.

## I closed the app without saving

Launch it again. Flowcraft restores the last diagram you were working on, including unsaved
changes. Then save it.

## Open and Save behave like downloads

You are running Flowcraft in a browser. That mode uses the browser's upload and download
instead of file dialogs. Run the [desktop app](./getting-started#run-the-desktop-app) for
native dialogs.

## Something else

[Open an issue](https://github.com/MrSoubi/flowcraft/issues) with the `.flow.json` file that
shows the problem and the steps to reproduce it.
