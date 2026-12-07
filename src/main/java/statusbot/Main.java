package statusbot;

import net.dv8tion.jda.api.JDA;
import net.dv8tion.jda.api.JDABuilder;
import net.dv8tion.jda.api.Permission;
import net.dv8tion.jda.api.entities.Activity;
import net.dv8tion.jda.api.events.interaction.command.SlashCommandInteractionEvent;
import net.dv8tion.jda.api.hooks.ListenerAdapter;
import net.dv8tion.jda.api.interactions.commands.DefaultMemberPermissions;
import net.dv8tion.jda.api.interactions.commands.OptionMapping;
import net.dv8tion.jda.api.interactions.commands.OptionType;
import net.dv8tion.jda.api.interactions.commands.build.Commands;
import net.dv8tion.jda.api.interactions.commands.build.OptionData;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * أوامر البوت:
 *   /status type name [hours] [minutes]  يغيّر حالة البوت نفسه مع عدّاد مدة بيزيد كل دقيقة.
 *   /app                                  يرد برابط تنزيل التطبيق (متغير البيئة APP_URL).
 *
 * متغيرات البيئة:
 *   DISCORD_TOKEN  توكن البوت (مطلوب)
 *   APP_URL        رابط التطبيق على GitHub Releases (اختياري)
 */
public class Main extends ListenerAdapter {

    private static final Path STATE_FILE = Path.of("state.properties");

    private static volatile String type = "playing";
    private static volatile String name = "Status Bot";
    private static volatile long startMs = System.currentTimeMillis();
    private static JDA jda;

    public static void main(String[] args) throws Exception {
        String token = System.getenv("DISCORD_TOKEN");
        if (token == null || token.isBlank()) {
            System.err.println("حط توكن البوت في متغير البيئة DISCORD_TOKEN");
            return;
        }

        loadState();

        jda = JDABuilder.createLight(token)
                .addEventListeners(new Main())
                .build()
                .awaitReady();

        jda.updateCommands().addCommands(
                Commands.slash("status", "غيّر حالة البوت مع عدّاد مدة")
                        .addOptions(
                                new OptionData(OptionType.STRING, "type", "نوع الحالة", true)
                                        .addChoice("Playing", "playing")
                                        .addChoice("Watching", "watching")
                                        .addChoice("Listening", "listening")
                                        .addChoice("Competing", "competing"),
                                new OptionData(OptionType.STRING, "name", "الاسم اللي هيظهر", true)
                                        .setMaxLength(100),
                                new OptionData(OptionType.INTEGER, "hours", "بقاله كام ساعة (اختياري)", false)
                                        .setMinValue(0),
                                new OptionData(OptionType.INTEGER, "minutes", "وكام دقيقة (اختياري)", false)
                                        .setRequiredRange(0, 59))
                        .setDefaultPermissions(DefaultMemberPermissions.enabledFor(Permission.MANAGE_SERVER)),
                Commands.slash("app", "رابط تنزيل التطبيق")
        ).queue();

        refresh();
        // تحديث كل دقيقة (حد ديسكورد للتحديثات 5 كل 60 ثانية، فده آمن)
        Executors.newSingleThreadScheduledExecutor()
                .scheduleAtFixedRate(Main::refresh, 60, 60, TimeUnit.SECONDS);

        System.out.println("البوت شغال: " + jda.getSelfUser().getName());
    }

    @Override
    public void onSlashCommandInteraction(SlashCommandInteractionEvent event) {
        switch (event.getName()) {
            case "status" -> {
                type = event.getOption("type").getAsString();
                name = event.getOption("name").getAsString();
                long hours = event.getOption("hours", 0L, OptionMapping::getAsLong);
                long minutes = event.getOption("minutes", 0L, OptionMapping::getAsLong);

                // وقت البداية = دلوقتي ناقص المدة اللي حددتها
                startMs = System.currentTimeMillis() - (hours * 60 + minutes) * 60_000L;

                saveState();
                refresh();

                event.reply("تم: **" + type + " " + name + "** (" + hours + "h " + minutes + "m)")
                        .setEphemeral(true).queue();
            }
            case "app" -> {
                String url = System.getenv("APP_URL");
                if (url == null || url.isBlank()) {
                    event.reply("التطبيق لسه مش جاهز. استنى شوية!").setEphemeral(true).queue();
                } else {
                    event.reply("نزّل التطبيق من هنا:\n" + url).queue();
                }
            }
            default -> { }
        }
    }

    private static void refresh() {
        long totalMinutes = Math.max(0, (System.currentTimeMillis() - startMs) / 60_000L);
        long h = totalMinutes / 60;
        long m = totalMinutes % 60;
        String text = name + " | " + h + "h " + String.format("%02d", m) + "m";

        Activity activity = switch (type) {
            case "watching" -> Activity.watching(text);
            case "listening" -> Activity.listening(text);
            case "competing" -> Activity.competing(text);
            default -> Activity.playing(text);
        };
        jda.getPresence().setActivity(activity);
    }

    private static void loadState() {
        if (!Files.exists(STATE_FILE)) return;
        try (InputStream in = Files.newInputStream(STATE_FILE)) {
            Properties p = new Properties();
            p.load(in);
            type = p.getProperty("type", type);
            name = p.getProperty("name", name);
            startMs = Long.parseLong(p.getProperty("startMs", String.valueOf(startMs)));
        } catch (Exception e) {
            System.err.println("ماقدرتش أقرأ state.properties: " + e.getMessage());
        }
    }

    private static void saveState() {
        try (OutputStream out = Files.newOutputStream(STATE_FILE)) {
            Properties p = new Properties();
            p.setProperty("type", type);
            p.setProperty("name", name);
            p.setProperty("startMs", String.valueOf(startMs));
            p.store(out, "status bot state");
        } catch (Exception e) {
            System.err.println("ماقدرتش أحفظ state.properties: " + e.getMessage());
        }
    }
}
