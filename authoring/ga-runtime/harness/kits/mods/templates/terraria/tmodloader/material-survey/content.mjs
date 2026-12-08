// Material Survey for tModLoader (Terraria 1.4.4): an assay kit, a sample bag and a chain of
// commissions defined by Mohs hardness. Uses vanilla textures, so the source needs no images.
export const METALS = {
  tin: { hardness: 15, ore: 'TinOre', tile: 'Tin' }, lead: { hardness: 15, ore: 'LeadOre', tile: 'Lead' },
  silver: { hardness: 25, ore: 'SilverOre', tile: 'Silver' }, gold: { hardness: 25, ore: 'GoldOre', tile: 'Gold' },
  copper: { hardness: 30, ore: 'CopperOre', tile: 'Copper' }, platinum: { hardness: 35, ore: 'PlatinumOre', tile: 'Platinum' },
  iron: { hardness: 40, ore: 'IronOre', tile: 'Iron' }, tungsten: { hardness: 75, ore: 'TungstenOre', tile: 'Tungsten' },
};
const TEXT = {
  'zh-CN': { name: 'Game-Anything：材料考察', kit: '检验工具', kitTip: '对着矿块使用：用玻璃和石英做划痕测试', bag: '样本袋', bagTip: '使用：把符合当前委托的矿交出去',
    soft: '划不动玻璃（硬度 < 5.5）', mid: '能划玻璃，划不动石英（5.5–7）', hard: '能划石英（硬度 > 7）', notOre: '这不是金属矿',
    mohs: '莫氏硬度约', commission: '委托', harder: '比{0}硬', softer: '比{0}软', need: '需要 {0} 块矿：{1}', accepted: '收下了！', wrong: '这些矿不符合委托：测出来的硬度不对。', notEnough: '数量不够。', done: '所有委托都完成了！',
    metals: { tin: '锡', lead: '铅', silver: '银', gold: '金', copper: '铜', platinum: '铂', iron: '铁', tungsten: '钨' }, and: '且' },
  en: { name: 'Game-Anything: Material Survey', kit: 'Assay Kit', kitTip: 'Use on an ore block: scratch-test it against glass and quartz', bag: 'Sample Bag', bagTip: 'Use: hand in ore that meets the current commission',
    soft: 'does not scratch glass (hardness < 5.5)', mid: 'scratches glass, not quartz (5.5-7)', hard: 'scratches quartz (hardness > 7)', notOre: 'This is not a metal ore',
    mohs: 'Mohs hardness about', commission: 'Commission', harder: 'harder than {0}', softer: 'softer than {0}', need: 'Need {0} ore: {1}', accepted: 'Accepted!', wrong: 'That ore does not meet the commission: its measured hardness is wrong.', notEnough: 'Not enough ore.', done: 'Every commission is done!',
    metals: { tin: 'tin', lead: 'lead', silver: 'silver', gold: 'gold', copper: 'copper', platinum: 'platinum', iron: 'iron', tungsten: 'tungsten' }, and: ' and ' },
};

/** Metals that satisfy a commission. */
export const fits = (c) => Object.entries(METALS).filter(([, m]) =>
  (c.harderThan === 'none' || m.hardness > METALS[c.harderThan].hardness) && (c.softerThan === 'none' || m.hardness < METALS[c.softerThan].hardness)).map(([k]) => k);

export function checkParams(params) {
  const problems = [];
  params.commissions.forEach((c, i) => {
    if (c.harderThan === 'none' && c.softerThan === 'none') problems.push(`commissions[${i}] needs a bound`);
    else if (!fits(c).length) problems.push(`commissions[${i}]: no metal fits`);
    else if (fits(c).length === Object.keys(METALS).length) problems.push(`commissions[${i}]: every metal fits`);
  });
  return problems;
}

const cs = (s) => JSON.stringify(s);

export function content(params, locale, context = {}) {
  const t = TEXT[locale];
  const modName = context.baseName ?? 'GameAnythingMaterialSurvey';
  const label = (c) => [c.harderThan !== 'none' && t.harder.replace('{0}', t.metals[c.harderThan]), c.softerThan !== 'none' && t.softer.replace('{0}', t.metals[c.softerThan])].filter(Boolean).join(t.and);
  const metals = Object.entries(METALS);
  const hardnessTable = metals.map(([, m]) => `            { TileID.${m.tile}, ${m.hardness} },`).join('\n');
  const oreTable = metals.map(([, m]) => `            { ItemID.${m.ore}, ${m.hardness} },`).join('\n');
  const commissions = params.commissions.map((c) => `            new Commission(${c.harderThan === 'none' ? 0 : METALS[c.harderThan].hardness}, ${c.softerThan === 'none' ? 100 : METALS[c.softerThan].hardness}, ${c.count}, ${cs(t.need.replace('{0}', c.count).replace('{1}', label(c)))}),`).join('\n');
  const shared = `using System.Collections.Generic;
using Microsoft.Xna.Framework;
using Terraria;
using Terraria.ID;
using Terraria.ModLoader;
using Terraria.ModLoader.IO;

namespace GameAnythingMaterialSurvey
{
${context.baseName ? '' : '    public class GameAnythingMaterialSurvey : Mod { }\n'}
    public record Commission(int Above, int Below, int Count, string Text);

    public static class Survey
    {
        // Mohs hardness x10 for the placed ore tiles and the ore items.
        public static readonly Dictionary<int, int> TileHardness = new()
        {
${hardnessTable}
        };
        public static readonly Dictionary<int, int> OreHardness = new()
        {
${oreTable}
        };
        public static readonly Commission[] Commissions =
        {
${commissions}
        };
        public static bool Fits(Commission c, int hardness) => hardness > c.Above && hardness < c.Below;
    }

    public class SurveyPlayer : ModPlayer
    {
        public int Step;

        public override void SaveData(TagCompound tag) => tag["step"] = Step;
        public override void LoadData(TagCompound tag) => Step = tag.GetInt("step");

        public override void OnEnterWorld() => Announce();

        public void Announce()
        {
            if (Step >= Survey.Commissions.Length) { Main.NewText(${cs(t.done)}, Color.Gold); return; }
            Main.NewText(${cs(t.commission)} + " " + (Step + 1) + "/" + Survey.Commissions.Length + ": " + Survey.Commissions[Step].Text, Color.Orange);
        }
    }
`;
  const kit = `
    public class AssayKit : ModItem
    {
        public override string Texture => "Terraria/Images/Item_" + ItemID.IronPickaxe;

        public override void SetDefaults()
        {
            Item.width = 24;
            Item.height = 24;
            Item.useStyle = ItemUseStyleID.Swing;
            Item.useTime = 20;
            Item.useAnimation = 20;
            Item.rare = ItemRarityID.Blue;
        }

        public override bool? UseItem(Player player)
        {
            if (player.whoAmI != Main.myPlayer) return true;
            Tile tile = Main.tile[Player.tileTargetX, Player.tileTargetY];
            Vector2 where = new Vector2(Player.tileTargetX * 16, Player.tileTargetY * 16);
            Rectangle box = new Rectangle((int)where.X, (int)where.Y - 16, 16, 16);
            if (!tile.HasTile || !Survey.TileHardness.TryGetValue(tile.TileType, out int hardness))
            {
                CombatText.NewText(box, Color.Gray, ${cs(t.notOre)});
                return true;
            }
            string band = hardness < 55 ? ${cs(t.soft)} : hardness < 70 ? ${cs(t.mid)} : ${cs(t.hard)};
            CombatText.NewText(box, Color.LightGreen, band);
            Main.NewText(band + " · " + ${cs(t.mohs)} + " " + (hardness / 10f).ToString("0.0"), Color.LightGreen);
            return true;
        }

        public override void AddRecipes() => CreateRecipe().AddIngredient(ItemID.Glass, 2).AddRecipeGroup(RecipeGroupID.Wood, 4).AddTile(TileID.WorkBenches).Register();
    }

    public class SampleBag : ModItem
    {
        public override string Texture => "Terraria/Images/Item_" + ItemID.WoodenCrate;

        public override void SetDefaults()
        {
            Item.width = 24;
            Item.height = 24;
            Item.useStyle = ItemUseStyleID.HoldUp;
            Item.useTime = 30;
            Item.useAnimation = 30;
        }

        public override bool? UseItem(Player player)
        {
            if (player.whoAmI != Main.myPlayer) return true;
            SurveyPlayer survey = player.GetModPlayer<SurveyPlayer>();
            if (survey.Step >= Survey.Commissions.Length) { survey.Announce(); return true; }
            Commission c = Survey.Commissions[survey.Step];
            int fitting = 0;
            bool wrongOre = false;
            foreach (Item item in player.inventory)
            {
                if (item.IsAir || !Survey.OreHardness.TryGetValue(item.type, out int hardness)) continue;
                if (Survey.Fits(c, hardness)) fitting += item.stack; else wrongOre = true;
            }
            if (fitting >= c.Count)
            {
                int left = c.Count;
                foreach (Item item in player.inventory)
                {
                    if (left == 0) break;
                    if (item.IsAir || !Survey.OreHardness.TryGetValue(item.type, out int hardness) || !Survey.Fits(c, hardness)) continue;
                    int take = System.Math.Min(left, item.stack);
                    item.stack -= take;
                    left -= take;
                    if (item.stack == 0) item.TurnToAir();
                }
                player.QuickSpawnItem(player.GetSource_GiftOrReward(), ItemID.GoldCoin, survey.Step + 1);
                Main.NewText(${cs(t.accepted)}, Color.Gold);
                survey.Step++;
                survey.Announce();
            }
            else if (wrongOre) Main.NewText(${cs(t.wrong)}, Color.IndianRed);
            else Main.NewText(${cs(t.notEnough)}, Color.IndianRed);
            return true;
        }

        public override void AddRecipes() => CreateRecipe().AddIngredient(ItemID.Silk, 2).AddTile(TileID.WorkBenches).Register();
    }
}
`;
  const hjson = (lang) => `Mods: {
	${modName}: {
		Items: {
			AssayKit: {
				DisplayName: ${cs(TEXT[lang].kit)}
				Tooltip: ${cs(TEXT[lang].kitTip)}
			}
			SampleBag: {
				DisplayName: ${cs(TEXT[lang].bag)}
				Tooltip: ${cs(TEXT[lang].bagTip)}
			}
		}
	}
}
`;
  return {
    'build.txt': `displayName = ${t.name}\nauthor = Game-Anything\nversion = 1.0\n`,
    'description.txt': `${t.name}\n`,
    'GameAnythingMaterialSurvey.csproj': `<Project Sdk="Microsoft.NET.Sdk">
  <Import Project="..\\tModLoader.targets" />
  <PropertyGroup>
    <AssemblyName>GameAnythingMaterialSurvey</AssemblyName>
    <LangVersion>latest</LangVersion>
  </PropertyGroup>
</Project>
`,
    'GameAnythingMaterialSurvey.cs': shared + kit,
    [`Localization/GameAnything/en-US.hjson`]: hjson('en'),
    [`Localization/GameAnything/zh-Hans.hjson`]: hjson('zh-CN'),
  };
}
