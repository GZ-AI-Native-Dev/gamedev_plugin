// Port Congestion for Cities: Skylines (first game). C# source the game compiles on start.
// Written for the game's built-in compiler: no C# 6+ syntax.
const TEXT = {
  'zh-CN': { name: 'Game-Anything：港口拥堵', desc: '找出卡住货运的路口', panel: '货运', trucks: '货车', blocked: '被堵', trips: '本段送达', jump: '跳到最堵的货车' },
  en: { name: 'Game-Anything: Port Congestion', desc: 'Find the junction that holds freight back', panel: 'Freight', trucks: 'Trucks', blocked: 'Blocked', trips: 'Trips this report', jump: 'jump to the worst jam' },
};
const cs = (s) => JSON.stringify(s);

export function content(params, locale, context = {}) {
  const t = TEXT[locale];
  const source = `using System.Collections.Generic;
using ColossalFramework.UI;
using ICities;
using UnityEngine;

namespace GameAnything.PortCongestion
{
${context.baseName ? '' : `    public class PortCongestionMod : IUserMod
    {
        public string Name { get { return ${cs(t.name)}; } }
        public string Description { get { return ${cs(t.desc)}; } }
    }
`}
    public class FreightPanel : LoadingExtensionBase
    {
        public static UILabel Label;

        public override void OnLevelLoaded(LoadMode mode)
        {
            UIView view = UIView.GetAView();
            Label = (UILabel)view.AddUIComponent(typeof(UILabel));
            Label.textScale = 0.9f;
            Label.textColor = new Color32(255, 248, 234, 255);
            Label.backgroundSprite = "GenericPanel";
            Label.color = new Color32(58, 52, 44, 230);
            Label.padding = new RectOffset(10, 10, 8, 8);
            Label.relativePosition = new Vector3(20f, 80f);
            Label.text = ${cs(t.panel)};
        }

        public override void OnLevelUnloading()
        {
            if (Label != null) Object.Destroy(Label.gameObject);
            Label = null;
        }
    }

    public class FreightWatch : ThreadingExtensionBase
    {
        private const float ReportSeconds = ${params.reportSeconds}f;
        private const int BlockedAt = ${params.blockedAt};
        private float elapsed;
        private HashSet<ushort> previous = new HashSet<ushort>();
        private ushort worst;
        private Vector3 worstPosition;
        private List<string> history = new List<string>();

        public override void OnUpdate(float realTimeDelta, float simulationTimeDelta)
        {
            if (FreightPanel.Label == null) return;
            if (Input.GetKeyDown(KeyCode.${params.hotkey}) && worst != 0)
            {
                InstanceID target = default(InstanceID);
                target.Vehicle = worst;
                ToolsModifierControl.cameraController.SetTarget(target, worstPosition, true);
            }
            if (simulationTimeDelta <= 0f) return;
            elapsed += realTimeDelta;
            if (elapsed < ReportSeconds) return;
            elapsed = 0f;
            Report();
        }

        private void Report()
        {
            Vehicle[] vehicles = VehicleManager.instance.m_vehicles.m_buffer;
            HashSet<ushort> current = new HashSet<ushort>();
            int trucks = 0;
            int blocked = 0;
            int longest = -1;
            for (int i = 1; i < vehicles.Length; i++)
            {
                Vehicle vehicle = vehicles[i];
                if ((vehicle.m_flags & Vehicle.Flags.Created) == 0 || vehicle.Info == null) continue;
                if (!(vehicle.Info.m_vehicleAI is CargoTruckAI)) continue;
                ushort id = (ushort)i;
                current.Add(id);
                trucks++;
                if (vehicle.m_blockCounter >= BlockedAt) blocked++;
                if (vehicle.m_blockCounter > longest)
                {
                    longest = vehicle.m_blockCounter;
                    worst = id;
                    worstPosition = vehicle.GetLastFramePosition();
                }
            }
            int trips = 0;
            foreach (ushort id in previous) if (!current.Contains(id)) trips++;
            previous = current;
            int share = trucks == 0 ? 0 : blocked * 100 / trucks;
            string line = ${cs(t.trucks)} + " " + trucks + " · " + ${cs(t.blocked)} + " " + share + "% · " + ${cs(t.trips)} + " " + trips;
            history.Insert(0, line);
            if (history.Count > 4) history.RemoveAt(4);
            FreightPanel.Label.text = ${cs(t.panel)} + "  (${params.hotkey}: " + ${cs(t.jump)} + ")\\n" + string.Join("\\n", history.ToArray());
        }
    }
}
`;
  return { 'Source/PortCongestion.cs': source };
}
