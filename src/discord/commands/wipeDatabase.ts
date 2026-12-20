import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';

export const data = new SlashCommandBuilder()
    .setName('wipedatabase')
    .setDescription('WARNING: WIPES THE ENTIRE DATABASE')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)

export async function execute(interaction: ChatInputCommandInteraction) {
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId('wipe_database')
            .setLabel('FULLY WIPE IT')
            .setEmoji('☠️')
            .setStyle(ButtonStyle.Danger)
    );

    if (interaction.user.id === process.env.ADMIN_USER_ID) {
        await interaction.reply({
            content: `Are you sure you want to **FULLY WIPE** the database?`,
            components: [row],
            flags: MessageFlags.Ephemeral,
        });
        return;
    } else {
        await interaction.reply({
            content: `You are not authorized to run this command.`,
            flags: MessageFlags.Ephemeral,
        });
    }
}