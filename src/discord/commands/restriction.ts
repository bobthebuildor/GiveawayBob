import { SlashCommandBuilder, ChatInputCommandInteraction } from 'discord.js';
import { db } from '../../db';
import ms from 'ms';

export const data = new SlashCommandBuilder()
    .setName('restriction')
    .setDescription('Manage user restrictions')
    .addSubcommand((sub) =>
        sub
            .setName('remove')
            .setDescription("Remove a user's restriction")
            .addUserOption((opt) =>
                opt.setName('user').setDescription("Infringing user").setRequired(true)
            )
    )
    .addSubcommand((sub) =>
        sub
            .setName('create')
            .setDescription('Restrict a user from joining giveaways')
            .addUserOption((opt) =>
                opt.setName('user').setDescription("Infringing user").setRequired(true)
            )
            .addStringOption((opt) =>
                opt.setName('time').setDescription("Amount of time the user will be restricted for (defaults to lifetime)").setRequired(false)
            )
    )

export async function execute(interaction: ChatInputCommandInteraction) {
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'create') { await create(interaction); return;}
    if (subcommand === 'remove') { await remove(interaction); return;}
}

async function create(interaction: ChatInputCommandInteraction) {
    const user = interaction.options.getUser('user', true);
    const duration = interaction.options.getString('time', false);

    let durationMs = ms(duration as ms.StringValue);

    if (!durationMs) {
        durationMs = 315576000000
    }

    db.prepare(`UPDATE linked_accounts SET is_restricted = ?, restriction_expires = ? WHERE discord_id = ?`).run(
        1,
        durationMs,
        user.id
    );

    await interaction.reply(
        `Successfully restricted <@${user.id}> until <t:${(durationMs + Date.now()) / 1000}:F>.`
    );
}

async function remove(interaction: ChatInputCommandInteraction) {
    const user = interaction.options.getUser('user', true);

    db.prepare(`UPDATE linked_accounts SET is_restricted = ? WHERE discord_id = ?`).run(
        0,
        user.id
    );

    await interaction.reply(
        `Successfully unrestricted <@${user.id}>.`
    );
}
