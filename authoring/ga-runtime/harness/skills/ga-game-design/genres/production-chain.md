# Tycoon / production chain

- **Core verb** Feed a line, automate handoffs, rebalance queues and dispatch orders for margin.
- **Fantasy** Build a reliable line by finding where materials and jobs wait.
- **Knowledge fits** Industrial engineering and economics decide throughput, working capital and
  contracts. A kiln's batch time and the packing rate set the capacity of the whole line. A faster
  feeder can tie up cash in inventory while output stays flat. In a materials variant, firing
  shrinkage determines which blanks make the required fit, changing both yield and station load.
- **Screen** Use a scrolling plan, factory-floor cutaway or machine close-up with zoom-out. Mark queues at the station that causes them.
- **Examples**
  - A 1910s bakery feeds one mixer, oven and cooling rack. Batch size shifts the bottleneck over a morning.
  - A lunar recycling cooperative expands through several workshops. Processing, storage and power capacity limit the contracts it can accept.
- **First minute** Carry a clay blank to the first bench within 30 seconds. Attach one feeder and
  watch the next run automatically into a short packing queue.
- **Ask** Line (two rates and one buffer) · demand (one contract with a deadline) · rebuild (refund
  during opening order).
- **Tension** Another kiln may look productive. A cheap packing shift raises output sooner but
  leaves the line exposed to the next batch change.
- **Feel** Input starvation raises a hollow flag and output obstruction raises a solid wedge. A
  remedy visibly drains the right queue.
- **Ceremonies**
  - The first automated batch follows the line in one tracking shot and the dispatch bell interrupts the
    machine rhythm.
  - A contract closes as the driver seals the loaded vehicle and the floor settles to idle.
- **Playable trial — Community print shop**
  - **Decision.** Promise the next order, allocate drying racks and route pages to binding. Wet ink occupies rack space and delays the next batch.
  - **Evidence.** Keep the press schedule fixed and change paper stock. Show where the blocked batch is held and what finishes by pickup. Include the first meaningful choice and finish through a result and retry with ordinary controls.
  - **Environment.** Expose queue lengths and estimates available to the operator. Verify conforming orders delivered under held-out order mixes. Compare informed and baseline runs with matching seeds.
  - 领域落地示例、参考出处和总审用法见[生产链拆解](../teardowns/production-chain.md)
- **Design examples**
  - Show items in motion so the stopped input or backed-up output identifies the faulty station.

    Reference: Factorio’s visible bottlenecks.

  - Show the full production line working and mark the first completed dispatch.

    Reference: Satisfactory’s first dispatch from an automated line.
- **Traps** Selling stored goods at a fixed premium regardless of cost can make stockpiling dominate
  the chain.
- **Edu trap** A production accounting form with decorative belts removes the routing game. Shipment
  success and margin must follow the rates, buffers and costs of what is installed on the floor.
- **Scale**
  - **Vertical slice** At least 60 minutes across orders with distinct materials, station
    bottlenecks and competing delivery windows. Fulfilled orders finance equipment that opens a
    different production chain.
  - **Full content** Add power and competing contracts, then 6–10 sites, 20+ production chains and
    25–45 hours of production goals.
- **Agent challenge** Bottleneck diagnosis and throughput planning. Vary part mixes, cycle rates
  and delivery deadlines. Verify shipments against demand and input budgets across several
  batches. Hold out station graphs and orders.
- **Later** Add reusable blueprints after performance and save/restore hold for a full shift at the
  first factory.
