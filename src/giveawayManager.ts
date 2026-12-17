import { Client, TextChannel, ActionRowBuilder, ButtonBuilder, ButtonStyle, ThreadChannel, ContainerBuilder, TextDisplayBuilder, MediaGalleryItemBuilder} from 'discord.js';
import { db, GiveawayRow } from './db';
import { sendKey } from '.';

export function startGiveawayManager(client: Client) {
    setInterval(async () => {
        const now = Date.now();
        const expired = db
            .prepare('SELECT * FROM giveaways WHERE ended = 0 AND end_time <= ?')
            .all(now) as unknown as GiveawayRow[];
        
        for (const giveaway of expired) {
            await endGiveaway(client, giveaway.message_id);
        }
    }, 5000);
};

export function pickWinners(messageId: string, count: number): string[] {
    const rows = db
        .prepare('SELECT discord_id FROM entries WHERE message_id = ?')
        .all(messageId) as unknown as { discord_id: string }[];
    
    const pool = rows.map((r) => r.discord_id);
    const winners: string[] = [];
    const limit = Math.min(count, pool.length);

    for (let i = 0; i < limit; i++) {
        const idx = Math.floor(Math.random() * pool.length);
        winners.push(pool.splice(idx, 1)[0]);
    }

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

    const winners = pickWinners(giveaway.message_id, giveaway.winner_count);
    const totalEntries = (
        db.prepare('SELECT COUNT(*) as count FROM entries WHERE message_id = ?').get(messageId) as unknown as { count: number }
    ).count;

    const winnerText = winners.length > 0 ? winners.map((id) => `<@${id}>`).join(', ') : 'No valid entries.';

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