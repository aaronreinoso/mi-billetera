import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS } from '../components/ui';
import {
  createExpense,
  fetchCategories,
  updateExpense,
} from '../services/expenseService';
import { getHouseholdMembers } from '../services/groupService';
import type { AddExpenseScreenProps, Category, Profile, SplitRatio } from '../types';
import {
  formatLocalIsoTimestamp,
  formatShortDate,
  parseAmountInput,
  resolveCategoryColor,
} from '../utils/formatters';

interface QuickPreset {
  label: string;
  description: string;
  keywords: string[];
}

const QUICK_PRESETS: QuickPreset[] = [
  { label: '🛒 Súper', description: 'Supermercado', keywords: ['super', 'comida', 'mercado', 'alimento', 'despensa'] },
  { label: '☕ Café', description: 'Café y snacks', keywords: ['cafe', 'comida', 'restaurante', 'salida'] },
  { label: '🍔 Comida', description: 'Cena / Delivery', keywords: ['comida', 'restaurante', 'cena', 'almuerzo'] },
  { label: '🚕 Transporte', description: 'Uber / Combustible', keywords: ['transporte', 'auto', 'uber', 'viaje', 'movilidad'] },
  { label: '💡 Servicios', description: 'Luz / Internet', keywords: ['servicio', 'hogar', 'casa', 'luz', 'factura'] },
];

const QUICK_AMOUNTS = [5, 10, 20, 50, 100];

type DatePresetKey = 'today' | 'yesterday' | 'twoDaysAgo' | 'original';

export default function AddExpenseScreen({ navigation, route }: AddExpenseScreenProps) {
  const insets = useSafeAreaInsets();
  const expenseToEdit = route.params?.expenseToEdit;

  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [splitRatio, setSplitRatio] = useState<SplitRatio>(
    expenseToEdit?.split_ratio || '50_50',
  );
  const [household, setHousehold] = useState<{
    currentProfile: Profile | null;
    partnerProfile: Profile | null;
  }>({ currentProfile: null, partnerProfile: null });
  const [paidByProfileId, setPaidByProfileId] = useState<string | null>(
    expenseToEdit?.profile_id || null,
  );
  const [datePreset, setDatePreset] = useState<DatePresetKey>(
    expenseToEdit ? 'original' : 'today',
  );
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    setCategoriesError(null);
    try {
      const data = await fetchCategories();
      setCategories(data);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'No se pudieron cargar las categorías.';
      setCategoriesError(message);
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    getHouseholdMembers()
      .then((data) => {
        setHousehold(data);
        if (!expenseToEdit && data.currentProfile?.id) {
          setPaidByProfileId(data.currentProfile.id);
        }
      })
      .catch(() => {});
  }, [expenseToEdit]);

  useEffect(() => {
    if (expenseToEdit) {
      setAmount(String(expenseToEdit.amount));
      setDescription(expenseToEdit.description);
      const initialCategoryId =
        expenseToEdit.category_id ?? expenseToEdit.categories?.id ?? null;
      setSelectedCategory(initialCategoryId);
      setSplitRatio(expenseToEdit.split_ratio || '50_50');
      if (expenseToEdit.profile_id) {
        setPaidByProfileId(expenseToEdit.profile_id);
      }
      setDatePreset('original');
      navigation.setOptions({ title: 'Editar Gasto' });
    } else {
      navigation.setOptions({ title: 'Nuevo Gasto' });
    }
  }, [expenseToEdit, navigation]);

  const computeTargetIsoDate = useCallback(() => {
    if (datePreset === 'original' && expenseToEdit?.date) {
      return expenseToEdit.date;
    }
    const target = new Date();
    if (datePreset === 'yesterday') {
      target.setDate(target.getDate() - 1);
    } else if (datePreset === 'twoDaysAgo') {
      target.setDate(target.getDate() - 2);
    }
    return formatLocalIsoTimestamp(target);
  }, [datePreset, expenseToEdit]);

  const handleQuickAmountAdd = (increment: number) => {
    const current = parseAmountInput(amount) ?? 0;
    const nextValue = Math.round((current + increment) * 100) / 100;
    setAmount(String(nextValue));
  };

  const handleSelectPreset = (preset: QuickPreset) => {
    setDescription(preset.description);
    if (categories.length > 0) {
      const matched = categories.find((cat) => {
        const normalizedName = cat.name.toLowerCase();
        return preset.keywords.some((kw) => normalizedName.includes(kw));
      });
      if (matched) {
        setSelectedCategory(matched.id);
      } else if (selectedCategory === null) {
        setSelectedCategory(categories[0].id);
      }
    }
  };

  const handleSave = async () => {
    const parsedAmount = parseAmountInput(amount);
    if (parsedAmount === null) {
      Alert.alert(
        'Monto inválido',
        'Por favor ingresa un monto mayor a 0 (por ejemplo: 12.50 o 12,50).',
      );
      return;
    }

    if (selectedCategory === null) {
      Alert.alert('Categoría requerida', 'Por favor selecciona una categoría para este gasto.');
      return;
    }

    setSaving(true);
    try {
      const resolvedDate = computeTargetIsoDate();
      const payload = {
        amount: parsedAmount,
        description,
        category_id: selectedCategory,
        date: resolvedDate,
        split_ratio: splitRatio,
        paid_by_profile_id: paidByProfileId || undefined,
      };

      const selectedCategoryObj =
        categories.find((cat) => cat.id === selectedCategory) ?? null;

      const profileNameSnapshot =
        paidByProfileId && household.partnerProfile?.id === paidByProfileId
          ? household.partnerProfile.full_name
          : household.currentProfile?.full_name || 'Tú';

      const snapshots = {
        category: selectedCategoryObj,
        profileName: profileNameSnapshot,
      };

      if (expenseToEdit) {
        await updateExpense(expenseToEdit.id, payload, snapshots);
      } else {
        const result = await createExpense(payload, snapshots);
        if (!result.synced) {
          Alert.alert(
            'Guardado en Modo Offline',
            'El gasto se guardó en tu dispositivo y se sincronizará automáticamente al recuperar la conexión.',
          );
        }
      }

      navigation.goBack();
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'No se pudo guardar el gasto.';
      Alert.alert('Error', message);
    } finally {
      setSaving(false);
    }
  };

  const renderCategory = ({ item, index }: { item: Category; index: number }) => {
    const isSelected = selectedCategory === item.id;
    const categoryColor = resolveCategoryColor(item.color, item.id ?? index, item.name);
    const iconName = (item.icon || 'pricetag-outline') as keyof typeof Ionicons.glyphMap;

    return (
      <TouchableOpacity
        style={[
          styles.catItem,
          isSelected && { backgroundColor: categoryColor, borderColor: categoryColor },
        ]}
        onPress={() => setSelectedCategory(item.id)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`Categoría ${item.name}`}
        accessibilityHint="Selecciona esta categoría para el gasto"
        accessibilityState={{ selected: isSelected }}
      >
        <View
          style={[
            styles.iconCircle,
            isSelected
              ? { backgroundColor: '#FFFFFF' }
              : { backgroundColor: `${categoryColor}18` },
          ]}
        >
          <Ionicons
            name={iconName}
            size={22}
            color={categoryColor}
          />
        </View>
        <Text
          style={[
            styles.catText,
            isSelected && { color: '#FFFFFF', fontWeight: '700' },
          ]}
          numberOfLines={1}
        >
          {item.name}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 24, 36) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Hero Amount Card */}
        <View style={styles.heroAmountCard}>
          <Text style={styles.heroLabel}>¿CUÁNTO GASTASTE?</Text>
          <View style={styles.inputContainer}>
            <Text style={styles.currency}>$</Text>
            <TextInput
              style={styles.inputAmount}
              value={amount}
              onChangeText={setAmount}
              placeholder="0.00"
              placeholderTextColor="#64748B"
              keyboardType="decimal-pad"
              returnKeyType="next"
              editable={!saving}
              accessibilityLabel="Monto del gasto"
              accessibilityHint="Ingresa la cantidad gastada, puedes usar punto o coma para decimales"
            />
          </View>

          {/* Quick Amount Increment Chips */}
          <View style={styles.quickAmountRow}>
            {QUICK_AMOUNTS.map((inc) => (
              <TouchableOpacity
                key={inc}
                style={styles.quickAmountChip}
                onPress={() => handleQuickAmountAdd(inc)}
                accessibilityRole="button"
                accessibilityLabel={`Sumar ${inc} pesos al monto`}
              >
                <Text style={styles.quickAmountChipText}>
                  +${inc.toLocaleString('en-US')}
                </Text>
              </TouchableOpacity>
            ))}
            {amount.length > 0 ? (
              <TouchableOpacity
                style={styles.clearAmountChip}
                onPress={() => setAmount('')}
                accessibilityRole="button"
                accessibilityLabel="Limpiar monto"
              >
                <Text style={styles.clearAmountChipText}>Limpiar</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Smart 1-Tap Presets */}
        <Text style={styles.label}>Carga rápida en 1 toque</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.presetsScroll}
        >
          {QUICK_PRESETS.map((preset) => {
            const isPresetActive = description === preset.description;
            return (
              <TouchableOpacity
                key={preset.label}
                style={[
                  styles.presetChip,
                  isPresetActive && styles.presetChipActive,
                ]}
                onPress={() => handleSelectPreset(preset)}
                accessibilityRole="button"
                accessibilityLabel={`Plantilla rápida ${preset.label}`}
                accessibilityState={{ selected: isPresetActive }}
              >
                <Text
                  style={[
                    styles.presetChipText,
                    isPresetActive && styles.presetChipTextActive,
                  ]}
                >
                  {preset.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Description Input */}
        <Text style={styles.label}>¿En qué?</Text>
        <TextInput
          style={styles.inputDesc}
          value={description}
          onChangeText={setDescription}
          placeholder="Ej: Supermercado, Uber, Cena..."
          placeholderTextColor="#94A3B8"
          returnKeyType="done"
          editable={!saving}
          accessibilityLabel="Descripción del gasto"
          accessibilityHint="Describe brevemente en qué se realizó el gasto"
        />

        {/* Date Selector Pills */}
        <Text style={styles.label}>Fecha del gasto</Text>
        <View style={styles.dateRow}>
          {expenseToEdit ? (
            <TouchableOpacity
              style={[
                styles.datePill,
                datePreset === 'original' && styles.datePillSelected,
              ]}
              onPress={() => setDatePreset('original')}
              accessibilityRole="button"
              accessibilityLabel={`Fecha original ${formatShortDate(expenseToEdit.date)}`}
              accessibilityState={{ selected: datePreset === 'original' }}
            >
              <Text
                style={[
                  styles.datePillText,
                  datePreset === 'original' && styles.datePillTextSelected,
                ]}
              >
                Original ({formatShortDate(expenseToEdit.date)})
              </Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={[
              styles.datePill,
              datePreset === 'today' && styles.datePillSelected,
            ]}
            onPress={() => setDatePreset('today')}
            accessibilityRole="button"
            accessibilityLabel="Fecha de hoy"
            accessibilityState={{ selected: datePreset === 'today' }}
          >
            <Text
              style={[
                styles.datePillText,
                datePreset === 'today' && styles.datePillTextSelected,
              ]}
            >
              Hoy
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.datePill,
              datePreset === 'yesterday' && styles.datePillSelected,
            ]}
            onPress={() => setDatePreset('yesterday')}
            accessibilityRole="button"
            accessibilityLabel="Fecha de ayer"
            accessibilityState={{ selected: datePreset === 'yesterday' }}
          >
            <Text
              style={[
                styles.datePillText,
                datePreset === 'yesterday' && styles.datePillTextSelected,
              ]}
            >
              Ayer
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.datePill,
              datePreset === 'twoDaysAgo' && styles.datePillSelected,
            ]}
            onPress={() => setDatePreset('twoDaysAgo')}
            accessibilityRole="button"
            accessibilityLabel="Hace 2 días"
            accessibilityState={{ selected: datePreset === 'twoDaysAgo' }}
          >
            <Text
              style={[
                styles.datePillText,
                datePreset === 'twoDaysAgo' && styles.datePillTextSelected,
              ]}
            >
              Hace 2 días
            </Text>
          </TouchableOpacity>
        </View>

        {/* Payer Selector (Who paid?) */}
        {household.partnerProfile ? (
          <>
            <Text style={styles.label}>¿Quién pagó?</Text>
            <View style={styles.payerRow}>
              <TouchableOpacity
                style={[
                  styles.payerChip,
                  (paidByProfileId === household.currentProfile?.id || !paidByProfileId) &&
                    styles.payerChipActive,
                ]}
                onPress={() => {
                  if (household.currentProfile?.id) {
                    setPaidByProfileId(household.currentProfile.id);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={`Pagado por ${household.currentProfile?.full_name || 'mí'}`}
                accessibilityState={{
                  selected:
                    paidByProfileId === household.currentProfile?.id || !paidByProfileId,
                }}
              >
                <Ionicons
                  name="person-circle-outline"
                  size={18}
                  color={
                    paidByProfileId === household.currentProfile?.id || !paidByProfileId
                      ? '#FFFFFF'
                      : COLORS.electricBlue
                  }
                />
                <Text
                  style={[
                    styles.payerChipText,
                    (paidByProfileId === household.currentProfile?.id || !paidByProfileId) &&
                      styles.payerChipTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {household.currentProfile?.full_name || 'Yo'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.payerChip,
                  paidByProfileId === household.partnerProfile.id && styles.payerChipActive,
                ]}
                onPress={() => {
                  setPaidByProfileId(household.partnerProfile!.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Pagado por ${household.partnerProfile.full_name || 'mi pareja'}`}
                accessibilityState={{
                  selected: paidByProfileId === household.partnerProfile.id,
                }}
              >
                <Ionicons
                  name="heart-circle-outline"
                  size={18}
                  color={
                    paidByProfileId === household.partnerProfile.id
                      ? '#FFFFFF'
                      : COLORS.emerald
                  }
                />
                <Text
                  style={[
                    styles.payerChipText,
                    paidByProfileId === household.partnerProfile.id &&
                      styles.payerChipTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {household.partnerProfile.full_name || 'Mi pareja'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}

        {/* Flexible Expense Split Selector */}
        <Text style={styles.label}>División del gasto</Text>
        <View style={styles.splitOptionRow}>
          <TouchableOpacity
            style={[
              styles.splitCard,
              splitRatio === '50_50' && styles.splitCardActive,
            ]}
            onPress={() => setSplitRatio('50_50')}
            accessibilityRole="button"
            accessibilityLabel="División 50/50 compartido"
            accessibilityHint="El gasto se reparte en partes iguales"
            accessibilityState={{ selected: splitRatio === '50_50' }}
          >
            <Ionicons
              name="people-outline"
              size={20}
              color={splitRatio === '50_50' ? '#FFFFFF' : COLORS.electricBlue}
            />
            <Text
              style={[
                styles.splitCardTitle,
                splitRatio === '50_50' && styles.splitCardTitleActive,
              ]}
            >
              50/50
            </Text>
            <Text
              style={[
                styles.splitCardSubtitle,
                splitRatio === '50_50' && styles.splitCardSubtitleActive,
              ]}
            >
              Compartido
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.splitCard,
              splitRatio === '100_mine' && styles.splitCardActive,
            ]}
            onPress={() => setSplitRatio('100_mine')}
            accessibilityRole="button"
            accessibilityLabel="División 100% mío"
            accessibilityHint="Gasto personal que no genera deuda para tu pareja"
            accessibilityState={{ selected: splitRatio === '100_mine' }}
          >
            <Ionicons
              name="person-outline"
              size={20}
              color={splitRatio === '100_mine' ? '#FFFFFF' : COLORS.amber}
            />
            <Text
              style={[
                styles.splitCardTitle,
                splitRatio === '100_mine' && styles.splitCardTitleActive,
              ]}
            >
              100% Mío
            </Text>
            <Text
              style={[
                styles.splitCardSubtitle,
                splitRatio === '100_mine' && styles.splitCardSubtitleActive,
              ]}
            >
              Personal
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.splitCard,
              splitRatio === '100_partner' && styles.splitCardActive,
            ]}
            onPress={() => setSplitRatio('100_partner')}
            accessibilityRole="button"
            accessibilityLabel="División 100% pareja"
            accessibilityHint="Gasto cubierto en nombre de tu pareja"
            accessibilityState={{ selected: splitRatio === '100_partner' }}
          >
            <Ionicons
              name="heart-outline"
              size={20}
              color={splitRatio === '100_partner' ? '#FFFFFF' : '#EC4899'}
            />
            <Text
              style={[
                styles.splitCardTitle,
                splitRatio === '100_partner' && styles.splitCardTitleActive,
              ]}
            >
              100% Pareja
            </Text>
            <Text
              style={[
                styles.splitCardSubtitle,
                splitRatio === '100_partner' && styles.splitCardSubtitleActive,
              ]}
            >
              En su nombre
            </Text>
          </TouchableOpacity>
        </View>

        {/* Category Picker */}
        <Text style={styles.label}>Categoría</Text>
        {categoriesError ? (
          <View style={styles.errorBox} accessibilityRole="alert">
            <Text style={styles.errorText}>{categoriesError}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={loadCategories}
              accessibilityRole="button"
              accessibilityLabel="Reintentar cargar categorías"
            >
              <Text style={styles.retryText}>Reintentar</Text>
            </TouchableOpacity>
          </View>
        ) : categoriesLoading ? (
          <View style={styles.categoriesLoader}>
            <ActivityIndicator size="small" color="#0A84FF" />
            <Text style={styles.loaderText}>Cargando categorías...</Text>
          </View>
        ) : (
          <View style={styles.categoriesWrapper}>
            <FlatList
              data={categories}
              renderItem={renderCategory}
              keyExtractor={(item) => item.id.toString()}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoriesList}
            />
          </View>
        )}

        {/* Primary Action CTA */}
        <TouchableOpacity
          style={[styles.saveButton, saving && styles.saveButtonDisabled]}
          onPress={handleSave}
          disabled={saving}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={expenseToEdit ? 'Actualizar Gasto' : 'Guardar Gasto'}
          accessibilityHint="Guarda los datos del gasto y regresa a la pantalla principal"
          accessibilityState={{ disabled: saving, busy: saving }}
        >
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.saveText}>
              {expenseToEdit ? 'Actualizar Gasto' : 'Guardar Gasto'}
            </Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  scrollContent: {
    flexGrow: 1,
    paddingTop: 18,
  },
  heroAmountCard: {
    backgroundColor: COLORS.obsidian,
    marginHorizontal: 20,
    borderRadius: RADIUS.xl,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 1,
    marginBottom: 6,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.14)',
    paddingBottom: 8,
  },
  currency: {
    fontSize: 38,
    fontWeight: '800',
    color: '#FFFFFF',
    marginRight: 8,
  },
  inputAmount: {
    fontSize: 38,
    fontWeight: '800',
    color: '#38BDF8',
    flex: 1,
    minHeight: 54,
    fontVariant: ['tabular-nums'],
  },
  quickAmountRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  quickAmountChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickAmountChipText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  clearAmountChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  clearAmountChipText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '700',
  },
  label: {
    marginLeft: 24,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginTop: 18,
  },
  presetsScroll: {
    paddingHorizontal: 20,
    gap: 8,
  },
  presetChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  presetChipActive: {
    backgroundColor: COLORS.obsidian,
    borderColor: COLORS.obsidian,
  },
  presetChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  presetChipTextActive: {
    color: '#FFFFFF',
  },
  inputDesc: {
    marginHorizontal: 20,
    fontSize: 16,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADIUS.md,
    color: COLORS.textPrimary,
  },
  dateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    gap: 8,
  },
  datePill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  datePillSelected: {
    backgroundColor: COLORS.electricBlue,
    borderColor: COLORS.electricBlue,
  },
  datePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  datePillTextSelected: {
    color: '#FFFFFF',
  },
  categoriesWrapper: {
    minHeight: 112,
  },
  categoriesList: {
    paddingHorizontal: 20,
    paddingVertical: 4,
  },
  categoriesLoader: {
    minHeight: 100,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  loaderText: {
    marginLeft: 10,
    fontSize: 14,
    color: COLORS.textMuted,
  },
  errorBox: {
    marginHorizontal: 20,
    padding: 14,
    borderRadius: RADIUS.md,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  errorText: {
    color: '#991B1B',
    fontSize: 13,
    flex: 1,
    marginRight: 12,
  },
  retryButton: {
    minHeight: 44,
    paddingHorizontal: 14,
    backgroundColor: '#DC2626',
    borderRadius: RADIUS.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  catItem: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    minWidth: 88,
    minHeight: 100,
    paddingHorizontal: 10,
    borderRadius: 16,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  catText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  payerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    gap: 8,
  },
  payerChip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  payerChipActive: {
    backgroundColor: COLORS.obsidian,
    borderColor: COLORS.obsidian,
  },
  payerChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  payerChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  splitOptionRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
  },
  splitCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  splitCardActive: {
    backgroundColor: COLORS.obsidian,
    borderColor: COLORS.obsidian,
  },
  splitCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 4,
    textAlign: 'center',
  },
  splitCardTitleActive: {
    color: '#FFFFFF',
  },
  splitCardSubtitle: {
    fontSize: 10,
    fontWeight: '500',
    color: COLORS.textMuted,
    marginTop: 2,
    textAlign: 'center',
  },
  splitCardSubtitleActive: {
    color: '#94A3B8',
  },
  saveButton: {
    backgroundColor: COLORS.obsidian,
    marginHorizontal: 20,
    marginTop: 28,
    minHeight: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  saveButtonDisabled: {
    opacity: 0.65,
  },
  saveText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
});
