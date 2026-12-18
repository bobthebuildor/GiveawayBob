import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { db } from '../../db';
import ms from 'ms';

export const data = new SlashCommandBuilder()
    .setName('restriction')
    .setDescription('Manage user restrictions')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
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

    if (user.bot) {
        await interaction.reply({ content: `Bots cannot be restricted.`, flags: MessageFlags.Ephemeral });
        return;
    }

    const duration = interaction.options.getString('time', false);

    const durationMs = duration ? ms(duration as ms.StringValue) : undefined;
    const finalDurationMs = (typeof durationMs === 'number' && durationMs > 0)
        ? durationMs
        : 315576000000; // 10 years

    db.prepare(`UPDATE linked_accounts SET is_restricted = ?, restriction_expires = ? WHERE discord_id = ?`).run(
        1,
        finalDurationMs,
        user.id
    );

    await interaction.reply(
        { content: `Successfully restricted <@${user.id}> until <t:${Math.floor((Date.now() + finalDurationMs) / 1000)}:F>.`, flags: MessageFlags.Ephemeral }
    );
}

async function remove(interaction: ChatInputCommandInteraction) {
    const user = interaction.options.getUser('user', true);

    if (user.bot) {
        await interaction.reply({ content: `Bots cannot be restricted.`, flags: MessageFlags.Ephemeral });
        return;
    }

    db.prepare(`UPDATE linked_accounts SET is_restricted = ?, restriction_expires = ? WHERE discord_id = ?`).run(
        0,
        null,
        user.id
    );

    await interaction.reply(
        { content: `Successfully unrestricted <@${user.id}>.`, flags: MessageFlags.Ephemeral }
    );
}
