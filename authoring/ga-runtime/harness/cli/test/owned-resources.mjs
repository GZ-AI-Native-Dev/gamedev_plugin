// Node can run after hooks while an allocation is still waiting on I/O.
export function ownedResources(t) {
  const disposals = [];
  t.after(async () => {
    const errors = [];
    for (const dispose of disposals.reverse()) {
      try { await dispose(); }
      catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, 'Test fixture cleanup failed');
  });

  return async (open, close) => {
    t.signal.throwIfAborted();
    const resource = await open();
    if (t.signal.aborted) {
      await close(resource);
      t.signal.throwIfAborted();
    }
    disposals.push(() => close(resource));
    return resource;
  };
}
