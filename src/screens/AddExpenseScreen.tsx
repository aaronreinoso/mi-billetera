import React, { useState, useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TextInput, 
  TouchableOpacity, 
  FlatList, 
  Alert, 
  ActivityIndicator 
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';

// Recibimos 'route' para leer los parámetros (el gasto a editar)
export default function AddExpenseScreen({ navigation, route }: any) {
  const { expenseToEdit } = route.params || {}; // ¿Viene un gasto para editar?

  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // 1. Cargar categorías
    const fetchCategories = async () => {
      const { data } = await supabase.from('categories').select('*');
      if (data) setCategories(data);
    };
    fetchCategories();

    // 2. Si estamos EDITANDO, rellenar los campos
    if (expenseToEdit) {
      setAmount(expenseToEdit.amount.toString());
      setDescription(expenseToEdit.description);
      setSelectedCategory(expenseToEdit.category_id);
      
      // Cambiamos el título de la pantalla
      navigation.setOptions({ title: 'Editar Gasto' });
    }
  }, [expenseToEdit]);

  const handleSave = async () => {
    if (!amount || !selectedCategory) {
      Alert.alert('Falta información', 'Por favor ingresa monto y categoría');
      return;
    }

    setLoading(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('No usuario');

      if (expenseToEdit) {
        // === MODO EDICIÓN: ACTUALIZAR ===
        const { error } = await supabase
          .from('expenses')
          .update({
            amount: parseFloat(amount),
            description: description || 'Gasto general',
            category_id: selectedCategory,
            // Nota: No actualizamos date ni profile_id para mantener el historial original
          })
          .eq('id', expenseToEdit.id); // Buscamos por ID

        if (error) throw error;
      } else {
        // === MODO CREACIÓN: INSERTAR NUEVO ===
        // Primero obtenemos el group_id (solo necesario al crear)
        const { data: profile } = await supabase
          .from('profiles')
          .select('group_id')
          .eq('id', user.id)
          .single();

        const { error } = await supabase.from('expenses').insert({
          amount: parseFloat(amount),
          description: description || 'Gasto general',
          category_id: selectedCategory,
          profile_id: user.id,
          group_id: profile?.group_id,
          date: new Date().toISOString(),
        });

        if (error) throw error;
      }

      navigation.goBack(); 

    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  const renderCategory = ({ item }: any) => (
    <TouchableOpacity 
      style={[
        styles.catItem, 
        selectedCategory === item.id && styles.catItemSelected
      ]}
      onPress={() => setSelectedCategory(item.id)}
    >
      <View style={[
        styles.iconCircle, 
        selectedCategory === item.id && { backgroundColor: '#fff' }
      ]}>
        <Ionicons 
          name={item.icon} 
          size={24} 
          color={selectedCategory === item.id ? '#007AFF' : '#666'} 
        />
      </View>
      <Text style={[
        styles.catText,
        selectedCategory === item.id && { color: '#fff', fontWeight: 'bold' }
      ]}>
        {item.name}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.label}>¿Cuánto gastaste?</Text>
      <View style={styles.inputContainer}>
        <Text style={styles.currency}>$</Text>
        <TextInput
          style={styles.inputAmount}
          value={amount}
          onChangeText={setAmount}
          placeholder="0.00"
          keyboardType="numeric"
        />
      </View>

      <Text style={styles.label}>¿En qué?</Text>
      <TextInput
        style={styles.inputDesc}
        value={description}
        onChangeText={setDescription}
        placeholder="Ej: Cena tacos, Uber, Luz..."
      />

      <Text style={styles.label}>Categoría</Text>
      <View style={{ height: 120 }}>
        <FlatList
          data={categories}
          renderItem={renderCategory}
          keyExtractor={(item) => item.id.toString()}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20 }}
        />
      </View>

      <TouchableOpacity 
        style={styles.saveButton} 
        onPress={handleSave}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.saveText}>
            {expenseToEdit ? 'Actualizar Gasto' : 'Guardar Gasto'}
          </Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

// ... (Los estilos se mantienen igual que antes, puedes copiar los del archivo anterior)
const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 60,
    backgroundColor: '#fff',
  },
  label: {
    marginLeft: 24,
    fontSize: 14,
    color: '#888',
    marginBottom: 8,
    marginTop: 20,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    paddingBottom: 10,
  },
  currency: {
    fontSize: 40,
    fontWeight: 'bold',
    color: '#333',
    marginRight: 10,
  },
  inputAmount: {
    fontSize: 40,
    fontWeight: 'bold',
    color: '#007AFF',
    flex: 1,
  },
  inputDesc: {
    marginHorizontal: 24,
    fontSize: 18,
    padding: 15,
    backgroundColor: '#f9f9f9',
    borderRadius: 12,
    color: '#333',
  },
  catItem: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 15,
    backgroundColor: '#f0f0f0',
    width: 80,
    height: 100,
    borderRadius: 16,
  },
  catItemSelected: {
    backgroundColor: '#007AFF',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  catText: {
    fontSize: 12,
    color: '#666',
  },
  saveButton: {
    backgroundColor: '#000',
    margin: 24,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
  },
  saveText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
});