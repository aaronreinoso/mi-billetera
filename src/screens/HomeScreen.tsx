import React, { useCallback, useEffect, useState } from "react";
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../../lib/supabase";
import { useFocusEffect } from "@react-navigation/native";

// Definimos la "forma" de nuestros datos para TypeScript
type Expense = {
  id: number;
  amount: number;
  description: string;
  date: string;
  categories: {
    name: string;
    icon: string;
  } | null;
  profiles: {
    full_name: string; // Para saber quién gastó (tú o ella)
  } | null;
};

export default function HomeScreen({ navigation }: any) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalMonth, setTotalMonth] = useState(0);

  // Función para descargar los gastos de Supabase
  const fetchExpenses = async () => {
    setLoading(true);

    // 1. Pedimos los gastos a la base de datos
    // El select busca: datos del gasto + nombre de la categoría + nombre del usuario
    const { data, error } = await supabase
      .from("expenses")
      .select(
        `
        *,
        categories (name, icon),
        profiles (full_name)
      `,
      )
      .order("date", { ascending: false }); // Los más nuevos primero

    if (error) {
      Alert.alert("Error", "No se pudieron cargar los gastos");
      console.error(error);
    } else {
      setExpenses(data || []);
      calculateTotal(data || []);
    }
    setLoading(false);
  };

  // Calcula cuánto han gastado este mes
  const calculateTotal = (data: Expense[]) => {
    const currentMonth = new Date().getMonth();
    const total = data.reduce((acc, item) => {
      const itemDate = new Date(item.date);
      // Solo sumamos si es del mes actual
      if (itemDate.getMonth() === currentMonth) {
        return acc + Number(item.amount);
      }
      return acc;
    }, 0);
    setTotalMonth(total);
  };

  // useFocusEffect hace que se recarguen los datos cada vez que "vuelves" a esta pantalla
  // (útil para cuando agregues un gasto y regreses aquí)
  useFocusEffect(
    useCallback(() => {
      fetchExpenses();
    }, []),
  );

  const handleExpenseOptions = (item: Expense) => {
    Alert.alert("Opciones", `¿Qué quieres hacer con "${item.description}"?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Editar",
        onPress: () =>
          navigation.navigate("AddExpense", { expenseToEdit: item }),
      },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase
            .from("expenses")
            .delete()
            .eq("id", item.id);

          if (error) Alert.alert("Error", "No se pudo eliminar");
          else fetchExpenses(); // Recargar la lista
        },
      },
    ]);
  };

  // Renderiza cada fila de la lista
  const renderItem = ({ item }: { item: Expense }) => (
    <TouchableOpacity 
      onLongPress={() => handleExpenseOptions(item)} // <--- AQUÍ LA MAGIA
      activeOpacity={0.7}
    >
      <View style={styles.card}>
        <View style={styles.iconContainer}>
          <Ionicons 
            name={item.categories?.icon as any || 'help'} 
            size={24} 
            color="#4A90E2" 
          />
        </View>
        
        <View style={styles.infoContainer}>
          <Text style={styles.description}>{item.description}</Text>
          <Text style={styles.subtext}>
            {new Date(item.date).toLocaleDateString()} • {item.profiles?.full_name || 'Alguien'}
          </Text>
        </View>

        <View>
          <Text style={styles.amount}>-${item.amount.toFixed(2)}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      {/* Header: Resumen del Mes */}
      <View style={styles.header}>
        {/* NUEVO BOTÓN PARA IR A ESTADÍSTICAS (Posicionado absoluto a la derecha) */}
        <TouchableOpacity 
          style={styles.statsButton}
          onPress={() => navigation.navigate('Stats')}
        >
          <Ionicons name="pie-chart" size={24} color="#fff" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Gasto Mensual</Text>
        <Text style={styles.headerAmount}>${totalMonth.toFixed(2)}</Text>
        <Text style={styles.headerSubtitle}>Tú y tu pareja 👫</Text>
      </View>

      {/* Lista de Gastos */}
      <View style={styles.listContainer}>
        <Text style={styles.sectionTitle}>Recientes</Text>
        <FlatList
          data={expenses}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 100 }} // Espacio para el botón flotante
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={fetchExpenses} />
          }
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              No hay gastos aún. ¡Ahorrando! 👏
            </Text>
          }
        />
      </View>

      {/* Botón Flotante (FAB) para Agregar */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate("AddExpense")}
      >
        <Ionicons name="add" size={32} color="#fff" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F2F2F7",
  },
  header: {
    backgroundColor: "#007AFF",
    padding: 24,
    paddingTop: 60, // Espacio para la barra de estado
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
  },
  headerTitle: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 16,
    fontWeight: "500",
  },
  headerAmount: {
    color: "#fff",
    fontSize: 40,
    fontWeight: "bold",
    marginVertical: 8,
  },
  headerSubtitle: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 14,
  },
  listContainer: {
    flex: 1,
    paddingHorizontal: 20,
    marginTop: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 10,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#F0F8FF",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  infoContainer: {
    flex: 1,
  },
  description: {
    fontSize: 16,
    fontWeight: "600",
    color: "#333",
  },
  subtext: {
    fontSize: 13,
    color: "#888",
    marginTop: 2,
  },
  amount: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#FF3B30", // Rojo para gastos
  },
  emptyText: {
    textAlign: "center",
    marginTop: 50,
    color: "#999",
    fontStyle: "italic",
  },
  fab: {
    position: "absolute",
    bottom: 30,
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#007AFF",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#007AFF",
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 6,
  },
  statsButton: {
    position: 'absolute',
    top: 50, // Ajusta según la altura de tu barra de estado
    right: 20,
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 20,
    zIndex: 10, // Para asegurar que sea tocable
  },
});
