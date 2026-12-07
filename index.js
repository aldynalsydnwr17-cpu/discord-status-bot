// أوامر البوت:
//   /status type name [hours] [minutes]  يغيّر حالة البوت مع عدّاد مدة بيزيد كل دقيقة.
//   /app                                  يرد برابط تنزيل التطبيق (متغير البيئة APP_URL).
//
// متغيرات البيئة:
//   DISCORD_TOKEN  توكن البوت (مطلوب)
//   APP_URL        رابط التطبيق على GitHub Releases (اختياري)

const fs = require('node:fs');
const path = require('node:path');
const {
  Client,
  GatewayIntentBits,
  ActivityType,
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('حط توكن البوت في متغير البيئة DISCORD_TOKEN');
  process.exit(1);
}

const STATE_FILE = path.join(__dirname, 'state.json');

const TYPES = {
  playing: ActivityType.Playing,
  watching: ActivityType.Watching,
  listening: ActivityType.Listening,
  competing: ActivityType.Competing,
};

let state = { type: 'playing', name: 'Status Bot', startMs: Date.now() };

function loadState() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (saved && TYPES[saved.type] !== undefined && typeof saved.startMs === 'number') {
      state = { type: saved.type, name: String(saved.name || state.name), startMs: saved.startMs };
    }
  } catch {
    // مفيش حالة محفوظة، هنبدأ بالافتراضي
  }
}

function saveState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state));
  } catch (e) {
    console.error('ماقدرتش أحفظ state.json:', e.message);
  }
}

function refresh(client) {
  const totalMinutes = Math.max(0, Math.floor((Date.now() - state.startMs) / 60000));
  const h = Math.floor(totalMinutes / 60);
  const m = String(totalMinutes % 60).padStart(2, '0');
  client.user.setActivity(`${state.name} | ${h}h ${m}m`, { type: TYPES[state.type] });
}

const commands = [
  new SlashCommandBuilder()
    .setName('status')
    .setDescription('غيّر حالة البوت مع عدّاد مدة')
    .addStringOption((o) =>
      o
        .setName('type')
        .setDescription('نوع الحالة')
        .setRequired(true)
        .addChoices(
          { name: 'Playing', value: 'playing' },
          { name: 'Watching', value: 'watching' },
          { name: 'Listening', value: 'listening' },
          { name: 'Competing', value: 'competing' },
        ),
    )
    .addStringOption((o) =>
      o.setName('name').setDescription('الاسم اللي هيظهر').setRequired(true).setMaxLength(100),
    )
    .addIntegerOption((o) =>
      o.setName('hours').setDescription('بقاله كام ساعة (اختياري)').setMinValue(0),
    )
    .addIntegerOption((o) =>
      o.setName('minutes').setDescription('وكام دقيقة (اختياري)').setMinValue(0).setMaxValue(59),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('app').setDescription('رابط تنزيل التطبيق'),
].map((c) => c.toJSON());

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once('clientReady', async () => {
  loadState();
  await client.application.commands.set(commands);
  refresh(client);
  // تحديث كل دقيقة (حد ديسكورد للتحديثات 5 كل 60 ثانية، فده آمن)
  setInterval(() => refresh(client), 60 * 1000);
  console.log(`البوت شغال: ${client.user.tag}`);
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'status') {
    const type = interaction.options.getString('type', true);
    const name = interaction.options.getString('name', true);
    const hours = interaction.options.getInteger('hours') ?? 0;
    const minutes = interaction.options.getInteger('minutes') ?? 0;

    // وقت البداية = دلوقتي ناقص المدة اللي حددتها
    state = { type, name, startMs: Date.now() - (hours * 60 + minutes) * 60000 };
    saveState();
    refresh(client);

    await interaction.reply({
      content: `تم: **${type} ${name}** (${hours}h ${minutes}m)`,
      flags: MessageFlags.Ephemeral,
    });
  } else if (interaction.commandName === 'app') {
    const url = process.env.APP_URL;
    if (!url) {
      await interaction.reply({
        content: 'التطبيق لسه مش جاهز. استنى شوية!',
        flags: MessageFlags.Ephemeral,
      });
    } else {
      await interaction.reply(`نزّل التطبيق من هنا:\n${url}`);
    }
  }
});

client.login(token);
