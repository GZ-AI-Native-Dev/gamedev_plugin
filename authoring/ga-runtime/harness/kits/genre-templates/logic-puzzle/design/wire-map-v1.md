# Three-wire test fixture, revision 1.0

Three isolated signal wires enter each board in a printed order. A straight plug preserves that order. An upper crossing exchanges lanes 1 and 2. A lower crossing exchanges lanes 2 and 3. The third lane stays connected to the same input. Each bay lists its compatible plugs. The paths cross in separate insulated conductors.

Each mark is an independent probe on an output lane after a specific bay. The probe lights only when the continuous path leads back to its printed input letter. A missing plug breaks continuity to all downstream probes. A wrong probe remains wrong if later plugs change the order downstream of it.

On test, the fixture accepts every complete compatible arrangement that energizes every marked probe from its designated input. Earlier boards stay in the shift's test record. The shift passes when every board passes. Reaching a maintenance slip's operation limit runs the test immediately. A plug, undo or pass uses one operation. Undo removes the last physical plug and restores its wire order and probe readings.

Signal identities, compatible plugs and probes represent an idealized pin-to-pin wire map. The fixture omits voltage, load, pair twist, signal integrity, interference, electrical installation and safety procedures.
