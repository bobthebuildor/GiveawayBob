import { Client, TextChannel, ActionRowBuilder, ButtonBuilder, ButtonStyle, ThreadChannel, ContainerBuilder, TextDisplayBuilder, MediaGalleryItemBuilder, messageLink} from 'discord.js';
import { db, GiveawayRow, User, Winner } from './db';
import { sendKey } from '.';
import { ownsGame } from './steamUtils';

const remindedWinners = new Set<string>();

export function startGiveawayManager(client: Client) {
    setInterval(async () => {
        const now = Date.now();
        const expired = db
            .prepare('SELECT * FROM giveaways WHERE ended = 0 AND end_time <= ?')
            .all(now) as unknown as GiveawayRow[];
        
        for (const giveaway of expired) {
            await endGiveaway(client, giveaway.message_id);
        }

        const ended = db
            .prepare('SELECT * FROM giveaways WHERE ended = 1 AND winners IS NOT NULL AND requires_steam = 1')
            .all() as unknown as GiveawayRow[];
        
        for (const giveaway of ended) {
            let winners: Winner[];
            
            try {
                winners = JSON.parse(giveaway.winners!);
            } catch {
                continue;
            }

            const missingProof = winners.filter((w) => !w.has_submitted_proof);
            if (missingProof.length === 0) continue;

            for (const winner of missingProof) {
                const reminderKey = `${giveaway.message_id}:${winner.discord_id}`
                if (remindedWinners.has(reminderKey)) continue;

                const gracePeriodMs = 24 * 60 * 60 * 1000;
                if (now - giveaway.end_time < gracePeriodMs) continue;

                remindedWinners.add(reminderKey);

                try {
                    const user = await client.users.fetch(winner.discord_id);
                    await user.send(
                        `Friendly reminder: please send proof of redemption for ${giveaway.prize} from the giveaway in ${process.env.MAIN_GUILD_NAME}.`
                    )

                    winner.times_reminded = (winner.times_reminded ?? 0) + 1;

                    db.prepare(`UPDATE giveaways SET winners = ? WHERE message_id = ?`).run(
                        JSON.stringify(winners),
                        giveaway.message_id
                    );

                } catch (error) {
                    console.error(`Failed to remind ${winner.discord_id}:`, error)
                }
            }
        }

    }, 5000);
};

export async function pickWinners(messageId: string, count: number): Promise<Winner[]> {
    const rows = db
        .prepare('SELECT discord_id FROM entries WHERE message_id = ?')
        .all(messageId) as unknown as { discord_id: string }[];
    
    const giveaway = db
        .prepare('SELECT * FROM giveaways WHERE message_id = ?')
        .get(messageId) as GiveawayRow | undefined;
    
    const getLinkedAccount = db.prepare(
        'SELECT * FROM linked_accounts WHERE discord_id = ?'
    );
    
    if (!giveaway) { return []; }
    
    const pool = rows.map((r) => r.discord_id);
    const winners: Winner[] = [];

    while (winners.length < count && pool.length > 0) {
        const idx = Math.floor(Math.random() * pool.length);
        const discord_id = pool.splice(idx, 1)[0];

        if (giveaway?.requires_steam) {
            const user = getLinkedAccount.get(discord_id) as User | undefined;

            if (!user?.steam_id || !giveaway.steam_id) {
                continue;
            }

            try {
                const steamRes = await ownsGame(user.steam_id, giveaway.steam_id)
                if (steamRes.ownsGame === true) {
                    continue;
                }
            } catch (error) {
                console.error(`Failed to check Steam ownership for ${discord_id}:`, error);
                continue;
            }
        }

        winners.push({
            discord_id,
            has_submitted_proof: false,
            times_reminded: 0,
        });
    }

    
    db.prepare(`UPDATE giveaways SET winners = ? WHERE message_id = ?`).run(
        JSON.stringify(winners),
        messageId
    );

    return winners;
}

export async function endGiveaway(client: Client, messageId: string): Promise<boolean> {
    const giveaway = db
    .prepare('SELECT * FROM giveaways WHERE message_id = ?')
    .get(messageId) as unknown as GiveawayRow | undefined;

    if (!giveaway || giveaway.ended === 1) return false;

    db.prepare('UPDATE giveaways SET ended = 1 WHERE message_id = ?').run(messageId);

    const channel = await client.channels.fetch(giveaway.channel_id).catch(() => null);
    if (!channel || !(channel instanceof TextChannel || channel instanceof ThreadChannel)) return true;

    const message = await channel.messages.fetch(giveaway.message_id).catch(() => null);
    if (!message) return true;

    const winners = await pickWinners(giveaway.message_id, giveaway.winner_count);
    const totalEntries = (
        db.prepare('SELECT COUNT(*) as count FROM entries WHERE message_id = ?').get(messageId) as unknown as { count: number }
    ).count;

    const winnerText = winners.length > 0 ? winners.map((winner) => `<@${winner.discord_id}>`).join(', ') : 'No valid entries.';

    const disabledRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId('join_giveaway')
            .setLabel('Giveaway Ended')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(true)
    );

    const endedEmbed = new ContainerBuilder()
        .setAccentColor(0x2b2d31)
        .addTextDisplayComponents( new TextDisplayBuilder().setContent(`## ${giveaway.prize}`) )
    
    const prizeImage = giveaway.prize_image;
    if (typeof prizeImage === 'string' && /^(https?:\/\/|attachment:\/\/)/i.test(prizeImage)) {
        endedEmbed.addMediaGalleryComponents((gallery) =>
            gallery.addItems(
                new MediaGalleryItemBuilder({
                    description: 'Game Image',
                    media: { url: prizeImage },
                })
            )
        );
    }

    endedEmbed
        .addTextDisplayComponents( new TextDisplayBuilder().setContent(
            `**Ended:** <t:${Math.floor(giveaway.end_time / 1000)}:R> (<t:${Math.floor(giveaway.end_time / 1000)}:f>)\n` +
            `**Hosted by:** <@${giveaway.host}>\n` +
            `**Winners:** ${winnerText}\n` +
            `**Entries:** ${totalEntries}`
        ))
        .addActionRowComponents(disabledRow)

    await message.edit({ components: [endedEmbed] });

    if (winners.length > 0) {
        if (giveaway.prize.includes("https://s.team/a/")) { giveaway.prize = giveaway.prize.replace(/\(([^)]+)\)/g, '(<$1>)'); }
        await message.reply(`Congratulations ${winnerText}! You won **${giveaway.prize}**!`);
        sendKey(giveaway, winners);
    } else {
        if (giveaway.prize.includes("https://s.team/a/")) { giveaway.prize = giveaway.prize.replace(/\(([^)]+)\)/g, '(<$1>)'); }
        await message.reply(`The giveaway for **${giveaway.prize}** ended with no entries.`);
    }

    return true;
}